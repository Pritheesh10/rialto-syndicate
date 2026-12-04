import { notFound } from "next/navigation";
import LoanDetail from "@/components/syndicate/LoanDetail";
import { replay } from "@/lib/syndicate/replay";

export function generateStaticParams() {
  return replay.loans.map((l) => ({ id: String(l.id) }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `Loan #${id} · Rialto Syndicate` };
}

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || !replay.loans.some((l) => l.id === n)) notFound();
  return <LoanDetail id={n} />;
}
