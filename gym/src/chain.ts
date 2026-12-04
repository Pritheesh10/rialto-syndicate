import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  http,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
  type TestClient,
  type WalletClient,
} from "viem";

/**
 * A local anvil chain for one gym run, and the few helpers the runner needs.
 *
 * Every run gets a fresh anvil (fixed start time, 64 unlocked accounts), so
 * runs never leak state into each other and the same seed gives the same
 * chain. Transactions go through anvil's unlocked accounts
 * (eth_sendTransaction), so no private key is handled anywhere.
 */

interface Artifact {
  abi: Abi;
  bytecode: Hex;
  deployedBytecode: Hex;
}

const ARTIFACTS = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "artifacts.json"), "utf8"),
) as Record<string, Artifact>;

export type ContractName =
  | "Mandates"
  | "CommitEscrow"
  | "Scorebook"
  | "SyndicateMarket"
  | "SyndicateVault"
  | "RialtoMarket"
  | "MockERC20"
  | "MockSecurity"
  | "MockHSS";

export function artifact(name: ContractName): Artifact {
  const a = ARTIFACTS[name];
  if (!a) throw new Error(`no artifact for ${name}; run node tools/gen-abi.mjs after forge build`);
  return a;
}

/** Gas for every gym transaction (block limit is 60M). See send(). */
export const TX_GAS = 30_000_000n;

export const HSS_ADDRESS: Address = "0x000000000000000000000000000000000000016b";

/** 2027-01-01T00:00:00Z: every run starts at the same chain time. */
export const GENESIS_TIME = 1_798_761_600;

export interface Chain {
  rpc: string;
  pub: PublicClient;
  test: TestClient;
  accounts: Address[];
  wallet(from: Address): WalletClient;
  stop(): void;
}

export async function startAnvil(port: number, accounts = 64): Promise<Chain> {
  const bin = process.env.ANVIL_BIN ?? "anvil";
  const proc: ChildProcess = spawn(
    bin,
    [
      "--port", String(port),
      "--accounts", String(accounts),
      "--balance", "1000000",
      "--timestamp", String(GENESIS_TIME),
      "--gas-limit", "60000000",
      "--silent",
    ],
    { stdio: "ignore" },
  );
  const rpc = `http://127.0.0.1:${port}`;
  const chain = defineChain({
    id: 31337,
    name: "anvil",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const transport = http(rpc, { retryCount: 0 });
  const pub = createPublicClient({ chain, transport, pollingInterval: 10 }) as PublicClient;
  const test = createTestClient({ chain, transport, mode: "anvil" }) as TestClient;

  const started = Date.now();
  for (;;) {
    try {
      await pub.getChainId();
      break;
    } catch {
      if (proc.exitCode !== null) throw new Error(`anvil exited with ${proc.exitCode}; is Foundry installed?`);
      if (Date.now() - started > 20_000) {
        proc.kill();
        throw new Error("anvil did not start within 20s");
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  const list = (await test.request({ method: "eth_accounts" } as never)) as Address[];
  const wallets = new Map<Address, WalletClient>();
  return {
    rpc,
    pub,
    test,
    accounts: list,
    wallet(from: Address) {
      let w = wallets.get(from);
      if (!w) {
        w = createWalletClient({ account: from, chain, transport });
        wallets.set(from, w);
      }
      return w;
    },
    stop() {
      proc.kill();
    },
  };
}

export async function deploy(c: Chain, from: Address, name: ContractName, args: readonly unknown[] = []): Promise<Address> {
  const a = artifact(name);
  const w = c.wallet(from);
  const hash = await w.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account: from, chain: w.chain });
  const rc = await c.pub.waitForTransactionReceipt({ hash, pollingInterval: 10 });
  if (rc.status !== "success" || !rc.contractAddress) throw new Error(`deploy ${name} failed`);
  return rc.contractAddress;
}

/** Send a transaction and require success. Reverts surface as thrown errors (from gas estimation). */
export async function send(
  c: Chain,
  from: Address,
  address: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[] = [],
): Promise<Hex> {
  const w = c.wallet(from);
  // A fixed, generous gas limit. Estimation would find the least gas at which the call
  // succeeds, and the best-effort HIP-1215 scheduling inside award/repay/rebalance then
  // silently runs out of gas (63/64 rule) while the outer call still succeeds.
  const hash = await w.writeContract({ address, abi, functionName, args, account: from, chain: w.chain, gas: TX_GAS });
  const rc = await c.pub.waitForTransactionReceipt({ hash, pollingInterval: 10 });
  if (rc.status !== "success") {
    // Replay against the state the transaction saw, to name the revert.
    let reason = "unknown";
    try {
      await c.pub.simulateContract({ address, abi, functionName, args, account: from, blockNumber: rc.blockNumber - 1n });
      reason = `passes on the parent block (gas used ${rc.gasUsed})`;
    } catch (e) {
      reason = revertName(e);
    }
    throw new Error(`${functionName} reverted: ${reason}`);
  }
  return hash;
}

/** Like send, but returns the revert's short name instead of throwing. */
export async function trySend(
  c: Chain,
  from: Address,
  address: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[] = [],
): Promise<{ ok: true; hash: Hex } | { ok: false; reason: string }> {
  try {
    return { ok: true, hash: await send(c, from, address, abi, functionName, args) };
  } catch (e) {
    return { ok: false, reason: revertName(e) };
  }
}

export function revertName(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string } } };
  let cur: unknown = e;
  for (let i = 0; i < 6 && cur; i++) {
    const name = (cur as { data?: { errorName?: string } }).data?.errorName;
    if (name) return name;
    cur = (cur as { cause?: unknown }).cause;
  }
  return err.shortMessage ?? err.message ?? String(e);
}

export async function read<T>(c: Chain, address: Address, abi: Abi, functionName: string, args: readonly unknown[] = []): Promise<T> {
  return (await c.pub.readContract({ address, abi, functionName, args })) as T;
}

export async function now(c: Chain): Promise<number> {
  const b = await c.pub.getBlock();
  return Number(b.timestamp);
}

/** Move chain time forward and mine one block. */
export async function warp(c: Chain, seconds: number): Promise<void> {
  if (seconds <= 0) return;
  await c.test.increaseTime({ seconds });
  await c.test.mine({ blocks: 1 });
}

export async function warpTo(c: Chain, t: number): Promise<void> {
  const cur = await now(c);
  if (t > cur) await warp(c, t - cur);
}

/**
 * Put MockHSS at the Hedera Schedule Service address 0x16b. Etching copies
 * runtime code only, so the constructor's `capacity = true` is set by hand.
 */
export async function etchScheduleService(c: Chain, keeper: Address): Promise<void> {
  const a = artifact("MockHSS");
  await c.test.setCode({ address: HSS_ADDRESS, bytecode: a.deployedBytecode });
  await send(c, keeper, HSS_ADDRESS, a.abi, "setCapacity", [true]);
}

export interface Fired {
  index: number;
  to: Address;
  selector: Hex;
  ok: boolean;
}

/**
 * Play the network's part: execute every pending schedule whose second has
 * come, in order. A fired rebalance books the next one, which is not yet due,
 * so this always ends.
 */
export async function fireDue(c: Chain, keeper: Address, seen = { next: 0 }): Promise<Fired[]> {
  const abi = artifact("MockHSS").abi;
  const t = await now(c);
  const fired: Fired[] = [];
  const count = Number(await read<bigint>(c, HSS_ADDRESS, abi, "count"));
  for (let i = 0; i < count; i++) {
    const s = await read<readonly [Address, bigint, bigint, Hex, boolean, boolean]>(c, HSS_ADDRESS, abi, "scheduled", [BigInt(i)]);
    const [to, expiry, , callData, deleted, executed] = s;
    if (deleted || executed || Number(expiry) > t) continue;
    const hash = await send(c, keeper, HSS_ADDRESS, abi, "fire", [BigInt(i)]);
    // fire() returns (ok, ret); the inner call's success is in the trace, so re-check the target's effect via logs.
    const rc = await c.pub.waitForTransactionReceipt({ hash, pollingInterval: 10 });
    fired.push({ index: i, to, selector: callData.slice(0, 10) as Hex, ok: rc.logs.some((l) => l.address.toLowerCase() === to.toLowerCase()) });
  }
  seen.next = count;
  return fired;
}
