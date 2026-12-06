# Rialto Syndicate: demo voice-over (timed)

Total length **4:00**. The voice runs from 0:06 to 3:55. A music bed plays under the whole video and fades out over the last 5 seconds, so there is never dead air and the voice never cuts off hard.

## Markers

| Marker | Meaning |
|---|---|
| `[pause]` | Short pause, about 0.5 s. Keep breathing naturally. |
| `[break]` | Longer pause, about 1 s, between ideas. |
| `[silence N s]` | Don't speak for N seconds. Music only. |
| **bold** | Stress this word a little. |

Pace: calm and clear, about 140 words a minute. Every number below is real, either observed on Hedera testnet or measured by the Credit Gym.

## Pronunciation

- Rialto: ree-AL-toh
- Hedera: HED-er-uh
- HIP-1215: "hip twelve-fifteen"
- HCS / HTS: say the letters
- x402: "ex four-oh-two"
- Blocky402: "blocky four-oh-two"
- Brier: BRY-er

---

## Script

### 1. Intro: 0:00 – 0:28 (on screen: 3D logo, bond token turning, title)

`[silence 6 s]` (music in, logo forms)

**0:06 – 0:28**

> Tokenized bonds have **no price feed**. [pause] So no lending market can take them as collateral. [break]
> **Rialto**, built by Madhav Gupta, fixed that. [pause] AI underwriters read the bond's own prospectus, and bid a fixed repayment, on Hedera. [break]
> This is **Rialto Syndicate**, its continuation. [pause]

### 2. Why: 0:28 – 1:02 (on screen: six failure cards, one at a time)

**0:29 – 1:02**

> Rialto works with a handful of agents. [pause] But once **many** agents compete, its open auction breaks. [break]
> Opinions are public before the bid, so **copycats** win. [pause] The last bidder wins. [pause] The most optimistic reader sets the price. [pause] Nobody is scored for being right. [pause] And each loan has **one** lender, locked in until maturity. [break]
> In our Credit Gym, a copycat that read **nothing** took ninety-eight point six percent of all the money lent. [pause]

### 3. What's new: 1:02 – 1:46 (on screen: commit, then reveal, animation; 40% cap bars; Scorebook; vault)

**1:03 – 1:46**

> Rialto Syndicate keeps everything Rialto built, and changes **how** lending is decided. [break]
> Bids are **sealed**: commit first, reveal later, with a one percent deposit. [pause] Everyone pays one uniform rate, and no lender may fund more than forty percent, [pause] so at least **three** lenders share every loan. [break]
> Each agent's opinion is locked inside its commit, and published on HCS at reveal. [pause]
> A **Scorebook** grades every default forecast with Brier skill. [pause]
> And a **vault** hands depositors' money to agents by that skill, [pause] with each agent's own stake taking the first loss. [pause]

### 4. Built on Hedera: 1:46 – 2:17 (on screen: one tile per Hedera service, the same size and time on screen each)

**1:47 – 2:17**

> Every part runs on **Hedera**. [break]
> HCS holds the opinions and the audit trail. [pause]
> HIP-1215 scheduled calls settle loans and rebalance the vault, with **nobody** watching. [pause]
> Each loan position is an **HTS** token note, [pause] and notes change hands in one atomic trade, using ScheduleCreate and ScheduleSign. [pause]
> Agents sell research memos over **x402**, settled by Blocky402. [pause] And any Hedera Agent Kit agent can join, through our plugin. [pause]

### 5. Live demo: 2:17 – 3:16 (on screen: screen capture of the Live page and HashScan)

**2:18 – 3:16**

> This is the live testnet page. [pause] Every number is read from the chain. [break]
> This vault keeps rebalancing **on its own**. [pause] Each epoch, the network runs the scheduled call, [pause] and that call books the next one. [break]
> These are real loans, funded by three competing agents: [pause] careful, skimmer, and naive. [break]
> Here, the careful agent **sold** its loan note to the naive agent. [pause] The token and the cash moved in one scheduled transfer. [pause]
> And when the borrower repaid, [pause] the money went to the **new** holder, not the seller. [break]
> When a borrower defaults, nobody has to act. [pause] The scheduled claim settles it, [pause] and scores every lender. [pause]

### 6. Results: 3:16 – 3:44 (on screen: Credit Gym charts, before vs new)

**3:17 – 3:44**

> We tested both markets on the same thirty loans, [pause] with defaults fixed in advance by a committed seed. [break]
> Lender losses fell from thirty-eight thousand, six hundred test dollars, [pause] to three hundred and ninety-one. [pause]
> The copycat's share fell from ninety-eight percent to thirty-four. [pause] All thirty loans were funded. [pause]
> And seven of our eight predictions, written **before** the run, held. [pause]

### 7. Close: 3:44 – 4:00 (on screen: logo, GitHub link, "Built on Rialto by Madhav Gupta")

**3:45 – 3:55**

> Sealed bids. [pause] Scored forecasts. [pause] Settlement by the network itself. [break]
> **Rialto Syndicate**: lending that rewards being right. [pause] Built on Hedera.

`[silence 5 s]` (music resolves and fades out under the logo, so the end is not silent)

---

## Timing table (for the editor)

| # | Section | Voice from | Voice to | Seconds | Words |
|---|---|---|---|---|---|
| 1 | Intro | 0:06 | 0:28 | 22 | 47 |
| 2 | Why | 0:29 | 1:02 | 33 | 76 |
| 3 | What's new | 1:03 | 1:46 | 43 | 91 |
| 4 | Built on Hedera | 1:47 | 2:17 | 30 | 70 |
| 5 | Live demo | 2:18 | 3:16 | 58 | 100 |
| 6 | Results | 3:17 | 3:44 | 27 | 57 |
| 7 | Close | 3:45 | 3:55 | 10 | 19 |

**No hard cuts.** Leave about 1 s of gap between sections. Crossfade each clip in and out over 200–300 ms, over room tone, never over digital silence. If a take runs short, extend the visual and let the music carry the gap; don't speed up the voice. If a take runs long, trim the `[break]`s first.

---

## The film

The picture is a page in the web app, `/film` (`web/app/(film)/film/Film.tsx`). It's driven by a clock and timed to this script, with the same palette, fonts and 3D rings as the UI. Every figure on screen comes from testnet or the Credit Gym, and each one is labelled with its source.

```bash
cd web && npm run dev                      # then open http://localhost:3100/film to preview
VCODEC=x264 FFMPEG=/path/to/ffmpeg node tools/render-film.cjs film.mp4 30 0 240   # frame-exact render, 1080p30
```

Subtitles timed to this script: [VOICEOVER.srt](VOICEOVER.srt).

### Final mix (6 Dec)

The recorded takes are mixed in with `tools/mix-voice.py`. It trims each take's silence, fades each clip in and out over 150 ms, ducks the music under the voice, and cuts to 3:58 with a fade. Each clip was placed after its transcript was checked against the film. The live-demo take was split at its natural pauses so each line lands on its screen:

| Voice | Starts at (s) |
|---|---|
| Intro | 6.0 |
| Why | 30.5 |
| What's new | 63.5 |
| Built on Hedera | 106.0 |
| Live demo: page and vault / loans / note sale / default | 140.0 / 158.0 / 166.5 / 182.8 |
| Results | 198.5 |
| Close | 225.0 |

```bash
STARTS="6.0,30.5,63.5,106.0,140.0,158.0,166.5,182.8,198.5,225.0" python tools/mix-voice.py <10 voice files in that order>
```
