# torihiki (取引)

A deterministic exchange state machine, built to run fully on-chain — the open
replacement for Hyperliquid's closed HyperCore.

**Deployment status: devnet, single operator.** The engine is the on-chain
design; the deployment is not yet a decentralized exchange. `torihiki-node`
runs it as one sequencer and as a four-replica BFT set whose four keys one
party holds; collateral is a faucet grant; nothing can be withdrawn to another
chain. Every node carries eight flags for `/head` (`:decentralization`) and
`/.well-known/torihiki` (torihiki-node#38 — merged, not yet deployed: the
running devnet is stalled and a Durable Object does not pick up a deploy), all
false until their gates pass in production — see
[`docs/decentralization-roadmap.md`](docs/decentralization-roadmap.md). Until
D1–D4 are true, do not describe this as decentralized.

**Tier**: `T2` **Role**: `library` **Status**: execution layer implemented and
benchmarked; verifiable single-sequencer log implemented; snapshot/restore
round-trips to byte-identical `canonical-bytes`; not yet attached to
consensus.

## Which id a key may claim

An account id was claimed by first use. Under a single sequencer the owner is
always first, so this looked fine and shipped.

Under consensus it is not fine. **The party ordering transactions sees a
pending binding before it commits and can insert its own binding for that id
first** — and then the genuine owner is refused `:wrong-key` on their own
account, permanently. A Byzantine leader did exactly that in
`engi`'s `torihiki-on-engi` harness: account 1 ended at −50, exactly the
thief's order, while 34 of the owner's transactions were refused.

With a `derive-fn` supplied, a key may only bind the id derived from it:

```clojure
(auth/check ex envelope chain verify-fn derive-fn)
;; own id        -> nil
;; somebody else's -> :not-your-account
```

Already-bound accounts are untouched — derivation decides who may **claim** an
id, not who may keep using one they hold, or changing the derivation would
confiscate every existing account.

### The old note here had the comparison backwards

It said deriving the id trades a registration race for an account collision,
and that this was worse. It is not. **A collision is refused** — the second
key gets `:wrong-key`, sees it, and can use another key — while **the race is
silent, permanent, and profitable for whoever orders the transactions**. And
the slab holds i53 rather than 32 bits, so a collision needs tens of millions
of accounts rather than tens of thousands.

Without a `derive-fn`, ids stay first-come, which is correct for replaying a
history already agreed and wrong anywhere a proposer can front-run — so it is
a decision the caller makes rather than a default.

`torihiki.address/derive` is the concrete one, in one place for everybody who
has to agree on it: the engine, the node, and the browser deciding which
account to trade as. **One implementation and not three** — a browser
computing its own address while the chain computes a different one is a user
who cannot sign for the account they are shown, and the symptom is a rejection
naming the account, which reads as a permissions problem rather than an
arithmetic one. The test pins two known keys to two known ids for exactly that
reason: a derivation that drifts locks somebody out and nothing else notices.

## Collateral has to come from somewhere

Every number the clearinghouse produces — initial margin, maintenance margin,
the liquidation waterfall, the insurance fund, auto-deleveraging — is exact
arithmetic over collateral. None of it says where the collateral came from.

`:deposit` credited whichever account signed it, for any amount. So any
account could conjure collateral and every downstream number stayed exactly
correct, which is what made it invisible: nothing is wrong with the
arithmetic, the inputs are simply not backed by anything.

An exchange may now name a **bridge authority**, and then only it may credit
an account:

```clojure
(st/new-exchange {:market m :bridge-authority 900})
;; account 900 -> ok
;; anybody else -> :not-the-bridge
```

Configured closes the door, exactly as `:oracle-publishers` closes the direct
price setter. Leaving both open would make the authority decorative, since an
attacker would use the door that does not check.

Withdrawal is deliberately not gated: a holder moving their own collateral out
needs no authority beyond their signature, and the clearinghouse already
refuses to take more than is free.

**The default is nil, and the deployed devnet leaves it nil** — so on
`torihiki-node` today, any account credits itself. That is a devnet faucet,
and `/head` says so in its own response rather than leaving it to be inferred
from the absence of a bridge. The other half of a real deposit — something on
another chain that actually received the value — does not exist yet, and a
withdrawal here decrements a balance and pays out nowhere.

## What this is

Hyperliquid is not an EVM chain with an exchange deployed on it. Its trading
engine *is* the state machine, and its EVM sits beside that as a deliberately
slower composability surface. `torihiki` is that same idea, built here: the
order book, the clearinghouse, funding, and the liquidation waterfall as one
pure transition

```
(state, ordered-txs) -> (state', events)
```

with no consensus, no networking, and no I/O inside it. Consensus decides the
ORDER of transactions and nothing else; this library decides what that order
means. That split is what lets a validator *verify* a block by replaying it
rather than trusting whoever produced it.

HyperCore is closed source — `hyperliquid-dex/node` ships signed binaries and
documentation, not code — so nothing here is ported. It is derived from the
published specification and from first principles, and the places where the
specification is subtle are called out in the source.

## Measured throughput

```
$ script/jvm-bench.sh 10000000

  operations       10,000,000
  placed            4,501,960
  cancelled         2,918,203
  resting at end      839,431
  elapsed              3.169 s

  THROUGHPUT        3,155,313 ops/sec
  latency                 317 ns/op
```

That run was once set beside HyperCore's documented **~200,000 orders/sec**
as "15.8x". It is not the same axis: this is the book alone, and Hyperliquid's
figure is its whole execution layer. The comparison that is on the same axis
is [Against Hyperliquid](#against-hyperliquid), below.

### That number did not reproduce on 2026-08-04, on UNMODIFIED code

Re-running it before and after replacing the free list with a bit ladder
(below), back to back on one machine, same workload, same 839,431 resting at
the end:

| | 10,000,000 ops |
|---|---|
| free list (the code the 3.15M figure was measured on) | 25,314 ops/sec — 395.0 s |
| bit ladder | **37,902 ops/sec — 263.8 s** |

So the ladder is **1.5x faster** than what it replaced, and both are ~100x
below the recorded figure. The A/B is trustworthy — same machine, minutes
apart, identical workload — and the absolute numbers are not: this laptop runs
many concurrent agent sessions, and the recorded run says in its own text
"with other work running on the machine" without saying how much.

**The honest position is that the 3.15M figure is unverified rather than
wrong, and that nothing here should be quoted as a current measurement until
somebody re-runs it on a quiet machine.** It is left above rather than deleted
because deleting an inconvenient measurement is worse than labelling it.

The README already warned about exactly this: the benchmark asserts nothing and
gates nothing, so it can only rot in one direction — silently. It rotted.

### What the workload is

A steady-state mix (43% cancels, 45% passive quotes, 12% aggressive orders that
cross, book holding ~840k resting orders). It does **not** include margin,
fees, consensus, networking, signature verification, or persistence. What it
establishes is that the BOOK is not the bottleneck — and, measured below, it
is not: the state machine around it is.

### The benchmark could not run for three weeks

`bench.cljk` called `bk/cancel!` with the two-argument signature the book had
dropped, so every run died with an ArityException (41 consecutive red runs in
the maturity ledger). The first repair passed owner and oid in swapped order,
which ran clean and cancelled **nothing** — a book that only grows, reported as
a throughput. It now keeps the placer's id beside each ringed order, and a run
of 1,000+ operations in which no cancel succeeds exits 1 with
`REFUSED: no cancel succeeded`. Measured 2026-09-23 at 1,000,000 operations:
450,909 placed, **153,767 cancelled**, 137,348 ops/sec (load average 15–18).
The swapped-argument version, re-created on a copy, refuses as it should.

## Against Hyperliquid

Hyperliquid documents (hypercore/overview, read 2026-09-23):

> Mainnet currently supports approximately 200k orders/sec. [...] The current
> bottleneck is execution.

> For an order placed from a geographically co-located client, end-to-end
> latency has a median 0.2 seconds and 99th percentile 0.9 seconds.

The quotes, their source and which torihiki figure each may be compared with
are data: `bench/torihiki/hyperliquid-reference.edn`.

Since the bottleneck it names is execution, the comparable torihiki figure is
the whole state machine, not the book. `torihiki.hyperliquid` (alias
`:bench-hl`) drives `apply-block` — validation, margin, fees, the liquidation
sweep — over a workload the engine itself generates (cancels name orders that
are actually resting), then replays it from genesis in four stages:

| stage | txs/sec | block p50 | block p99 | vs 200k |
|---|---|---|---|---|
| execution (unsigned replay) | 24,292 | 77.8 ms | 120.5 ms | 0.12x |
| + Ed25519 verify, sequential | 1,819 | 1,076 ms | 1,205 ms | 0.01x |
| + Ed25519 verify, parallel pre-pass | 7,011 | 239 ms | 536 ms | 0.04x |
| + parallel verify + state root every block | 4,506 | 373 ms | 748 ms | 0.02x |

2026-09-23, 80,000 txs in 40 blocks of 2,000 over 64 accounts (29,784 cancels,
40,658 quotes, 9,558 IOC takers; 14,204 book events; 0 rejected), 10 cores,
JDK 21, load average 8–18 from other sessions — the same caveat as the book
figure above: an A/B on one machine is trustworthy, the absolutes are not
until re-run on a quiet one.

What the table says:

- **Execution alone is ~1/8 of Hyperliquid's figure.** The book is ~5x faster
  than the state machine around it, so the gap is in margin, fees and the
  per-block sweep, not in matching.
- **Signature verification dominates everything else.** JDK 21's Ed25519
  verify measured 469 µs per call against 9.4 µs to build the signed payload.
  Validity of a signature does not depend on state — the payload is built from
  the envelope alone — so a replica may verify a block's signatures in parallel
  before applying it and let `torihiki.auth` look the verdicts up; the
  state-dependent checks (bound key, expected nonce) still run in block order.
  That pre-pass is 3.9x, and it ends on the same state root as sequential
  verification or the run refuses.
- **Latency is not comparable yet, only bounded.** Per-block compute
  (p50 373 ms with the root) is a lower bound on torihiki's end-to-end
  latency; consensus and network are not in it. The end-to-end number comes
  from `torihiki-node`'s `script/latency_probe.cljk` against a deployed chain,
  and on 2026-09-23 there was none to measure: validator-v3 had not committed a
  block past height 5805 in over 20 minutes (tip uncertified, w1 and w3 listed
  as equivocators), and the single sequencer refuses every current client's
  signature because it still runs code-version 12.

The run refuses (exit 1, reason printed) rather than report a number it did
not earn: a replay whose root differs from generation, any `:bad-signature`,
authentication changing which transactions were rejected, the parallel
pre-pass ending on a different root, no fills, no cancels, or more than 5% of
transactions rejected. Each refusal was fired once on a deliberately broken
copy, by its own reason; the unbroken copy exits 0.

### Running either benchmark

Both need the JVM, and `kbb -M:bench` does not reach it: kbb runs deps.edn
aliases on its SCI host, and the harness opens with
`(set! *unchecked-math* :warn-on-boxed)`, a JVM-only special form ("Unable
to resolve symbol: `*unchecked-math*`", kbb exit 1, measured 2026-10-24).
A plain `clojure -M:bench` over the repo tree does not reach it either: the
sources are `.cljk`, which the JVM does not load ("Could not locate
torihiki/bench__init.class...", measured 2026-10-24). The runs above are
`script/jvm-bench.sh` — the maturity loop's renamed-copy recipe (a copy of
`src/`, `test/`, `bench/`, `resources/` and `deps.edn` with `.cljk`
renamed to `.cljc`, plus the pinned dep shims) as one command.
`script/jvm-bench.sh [n]` runs `:bench`; `script/jvm-bench.sh --hl
[n-blocks block-size n-accounts]` runs `:bench-hl` (default `40 2000 64`).

The native book bench needs no JVM at all -- see
[The book, native, without a JVM](#the-book-native-without-a-jvm).

## Design

### The book (`torihiki.book`)

Three preallocated structures, O(1) on every path:

- a **price ladder** indexed directly by price — a price is not a key to look
  up, it is the array index
- an **intrusive FIFO** per level, so time priority is maintained rather than
  sorted
- a **four-level bit ladder** that answers "best bid / best ask" in a bounded
  number of word operations regardless of how sparse the book is

Order ids encode `slot * 2^20 + generation`, so cancel resolves by arithmetic
instead of a hash lookup, and the generation counter stops a stale cancel from
hitting whoever inherited a reused slot.

Free slots are a **fifth structure**: a bit ladder over the order slab, where a
set bit means free and a new order takes the **lowest** one.

It used to be a singly linked list threaded through `o-next` — one pointer swap
instead of a handful of word operations, and the faster of the two. It had to
go, because **a free list is history**. Which slot the next order gets depends
on the order slots were freed in, and nothing outside the book can reconstruct
that. Order ids are consensus-visible: a client cancels by id, a refused cancel
lands in `:rejected`, and `:rejected` is in the state root. So a replica that
restored from a snapshot and one that never restarted would hand out different
ids, refuse different cancels, and the chain would halt.

A ladder makes the free set a function of **which slots are occupied**, which
is exactly what a snapshot can carry. Same rule the trigger firing order and the
ADL ranking already follow: a total order nobody can buy.

### Snapshots (`torihiki.snapshot`)

`torihiki.log/replay` reconstructs the state by re-executing every block, which
is the right thing for **verifying** a chain and the wrong thing for **starting**
one. Replay costs O(chain), and a process that must pay that before it can
answer anything eventually cannot start at all.

That is not hypothetical. On 2026-08-04 the deployed validator spent long enough
replaying its log to exceed a Cloudflare Durable Object's CPU budget; the
platform reset the object, the reset discarded the in-memory state, and the next
invocation replayed from zero and exceeded it again — a crash loop that could
not end, because recovery **was** the work that killed it. Paging the replay
turned a permanent outage into a slow start. This removes the O(chain) instead
of bounding it.

`capture` / `restore` round-trip to **byte-identical `canonical-bytes`**, which
is the only comparison that matters — two states can be `=` and encode
differently, and it is the encoding a validator signs. Three things make that
true, and each of them was a change rather than an observation:

- **lowest-free slot allocation** (above), so the free set needs no carrying
- **generations of freed slots are carried**, up to the book's high-water mark,
  so a cancel already in flight cannot be handed a reused id
- **`:rejected` is carried.** It looks like block scratch — `apply-block` clears
  it every block — and the first version dropped it for that reason. The
  round-trip test said so in bytes: `encode-rejections` is part of
  `canonical-bytes`, so the root after block N includes block N's rejections.
  Whether something is state is decided by whether the root commits to it, not
  by how transient it feels.

The high-water mark tracks **peak simultaneously resting orders**, not total
ever placed, because allocation takes the lowest free slot — which is what keeps
a snapshot from growing with the chain. A book that churns 500 orders through
one slot has a high-water mark of 1.

The format is EDN, not JSON: account ids are integer keys and
`:oracle-publishers` is a set, and JSON has neither.

### Everything else

`torihiki.clearing` (positions, cross/isolated margin, the solvency test),
`torihiki.funding` (Hyperliquid's premium-index formula), and
`torihiki.liquidation` (book → backstop vault → insurance fund → ADL, all four
stages executing) are
ordinary immutable Clojure data. They run once per fill or once per hour, not
once per order, so clarity is worth more there than speed — and clarity is
worth a great deal, because that is where money is actually lost.

`torihiki.clearing` also carries **margin tiers** and **open interest**. A
market may declare tiers, and a position pays the rate of the tier its
notional falls into — past the last tier the last tier applies, so a position
does not escape the schedule by being bigger than anyone anticipated. Without
tiers every position pays the same rate regardless of size, which is how a
large position ends up under-collateralised: the book cannot absorb it at the
price the margin assumed, and the difference is paid by the insurance fund or
by ADL.

Open interest is maintained incrementally on every fill rather than summed on
demand — summing would make a risk check cost a walk of every account. A
market may declare a cap, and `torihiki.api` refuses orders that could breach
it. The check is deliberately conservative: whether an order opens new
interest depends on which side the counterparty is on, which is not known
until it matches, so it assumes the whole order could. Over-rejecting near the
cap is the safe direction — the other one discovers the breach only after it
cannot be undone.

`torihiki.oracle` decides where the external price comes from. The mark is
anchored to the oracle precisely so a thin book cannot be used to liquidate
people — and until this existed, `:oracle` was a transaction carrying an
already-agreed price, so whoever could send it moved the mark. The hole had
been pushed one layer down, not closed.

The aggregate is the **median** of fresh submissions from authorised
publishers. A mean lets one publisher move the result by however much they are
willing to lie; with a median a minority cannot move it at all, however
extreme their submissions. For an even count the lower middle is taken —
which of the two matters little, that it is stated matters.

Below quorum there is **no price**, not a bad one, and the oracle is marked
stale rather than silently reused. **A stale oracle stops liquidation**: bad
debt can grow while the feed is down, and that is the smaller cost, because a
liquidation is irreversible and waiting is not.

With publishers configured the direct setter is closed. Leaving both doors
open would make the aggregate decorative — an attacker would use the one that
does not aggregate.

`torihiki.mark` derives the **mark price** — what margin and liquidation are
measured against. It is deliberately not the last trade:

```
mark = oracle + clamp(impact-mid - oracle, ±band)
```

Using the last print as the mark is a way to liquidate other people: one lot
lifted through a thin book moves the mark, the mark decides who is under
maintenance margin, and the attacker collects. So the mark is anchored to the
oracle and may move only as far as the book can carry weight — `impact-mid`
is the midpoint of what a *reference-sized* order would actually pay, and the
band bounds the damage of even a well-funded manipulation. A book too thin to
price the reference size does not get to price itself; the mark is the oracle.
The last print is kept separately as `:last`, for display only.

`torihiki.trigger` holds **conditional orders** — stop-loss and take-profit.
A trigger sits outside the book, invisible and consuming no depth, until the
mark crosses its price; then it becomes an ordinary reduce-only order.

Which triggers fire is a total function of (triggers, mark), and the ORDER
they fire in is a consensus rule rather than an implementation detail: two
validators that fire them differently produce different books. So the order is
stated — by creation sequence, the one total order nobody can buy. Sorting by
trigger price would let a trader purchase priority with a fractionally closer
price.

Firing moves the book, which reprices the mark, which can arm more triggers.
That cascade is a real market event; the rounds are capped so it terminates,
and anything still armed at the cap waits for the next transaction rather than
being lost.

**reduce-only** is enforced in the clearinghouse (the book holds no positions,
so it cannot know). Oversized closes are clamped rather than rejected — the
intent is unambiguous — but the excess can never open a position on the other
side. Reduce-only orders do not rest: enforcing the check once at placement is
only sound if the order cannot outlive the position it was checked against.
Hyperliquid does let them rest; that is a stated difference.

`torihiki.api` is the request surface: validation, a closed rejection
taxonomy, and the read models a client needs (`book-snapshot`,
`account-state`, `market-info`). Pure — no transport, no serialization format.

It exists mostly because of one property: **application is total.** `apply-tx`
used to throw on a price level outside the ladder, which inside a block is not
a rejected order but a HALTED CHAIN — every validator stops at the same place,
so anyone who can submit a transaction can stop the chain with a typo. Every
transaction is now validated first; one that fails is recorded in `:rejected`
and skipped, never applied and never thrown from.

Rejections are part of the state root. Two validators must agree on what was
*refused* as much as on what was executed, or a sequencer could quietly drop a
transaction and still produce a matching root.

`torihiki.auth` answers **who is allowed to move an account**. Until it
existed, `:account` was a number a client asserted — anyone could submit a
transaction claiming to be account 5.

It looks like a transport concern and it is not: two of its three parts are
consensus state. The **nonce** is per-account state and every validator must
agree on it or they disagree about what is a replay; the **key binding** is
the same. Only the framing belongs to a transport, and that is the easy half.

The signed payload covers the chain id (a testnet signature must not authorise
a mainnet transaction), the account, the nonce, and every field that can
change what the transaction does. Nonces are strictly sequential — a gap would
let a key holder sign several transactions and choose their order later.

An authenticated transaction that then fails validation **still spends its
nonce**: the holder authorised that nonce for that transaction, and leaving it
unspent would keep the signature reusable. A failure of authentication spends
nothing, because such a message was never from the account.

Verification is injected (`verify-fn`), so this namespace imports no crypto —
same reason as `torihiki.log`.

`torihiki.state` folds a block and computes a state root.

### The log (`torihiki.log`)

A single sequencer, and a way for anyone to check that it did not lie. Blocks
are appended to a [`kotoba-lang/chain`](https://github.com/kotoba-lang/chain)
parent-linked content-addressed commit chain — reused rather than reinvented.

Two guarantees, and conflating them is how a chain ends up trusting its own
operator:

- `chain.core/verify-chain` proves the log was **not tampered with**. Every
  commit re-derives to its own CID; `seq` increases by exactly one.
- `torihiki.log/replay` proves the recorded state roots are **correct**. A
  sequencer can publish a perfectly well-formed, untampered chain in which
  every state root is invented — only re-executing the transactions catches
  that. There is a test for exactly this case.

Storage (`put!`/`get-fn`) and signing (`sign-fn`/`verify-fn`) are injected,
so this namespace performs no I/O and imports no crypto. The second one
mattered when it was written: `kotoba-lang/ed25519` was then JVM-only, and
importing it would have stopped the browser that wants to check the log from
being able to. That repository is now
[`kotoba-lang/org-ietf-ed25519`](https://github.com/kotoba-lang/org-ietf-ed25519)
and its `ed25519.sign` is portable `.cljk` — `kotoba-lang/tsunagi` depends on
it and runs its tests under `kbb --backend sci` — so the platform is no longer
the reason. Injection still keeps the signer a caller's choice.

This is a **sequencer, not consensus**. One writer decides the order; nothing
here votes or tolerates a Byzantine peer. Saying otherwise would be the lie
ADR-2608010930 Decision 5 exists to forbid.

## Determinism, and how it is enforced

Two validators that disagree on one bit produce different state roots and the
chain halts. Every rule below exists because breaking it is easy:

- **No floating point.** All values are integers in the i53 domain
  (`torihiki.fixed`), checked on the way into storage. i53 rather than i64
  because that is the widest integer both the JVM and JS represent exactly,
  and a state machine whose two implementations disagree above 2^53 is worse
  than one that refuses those values outright.
- **One rounding rule.** Floor division is the only primitive; everything else
  is expressed in terms of it, so "which way does this round" has exactly one
  answer.
- **No unordered iteration.** Every fold over accounts sorts first. Clojure
  map iteration order is unspecified, and this workspace has already recorded
  one case where a map silently stopped being ordered past eight entries.
- **No wall clock.** Logical time arrives in the block header. Liquidation
  cooldowns read it, never `System/currentTimeMillis`.
- **Total orderings, not partial ones.** The ADL ranking breaks ties by
  account id, because two nodes sorting equal-scored accounts differently
  would deleverage different traders.

`state-root` is **SHA-256** over a tagged, length-prefixed canonical encoding,
via [`kotoba-lang/bytes`](https://github.com/kotoba-lang/bytes) — pure,
synchronous, and identical on both platforms. It is safe to sign, which
matters because `torihiki.log` does exactly that. (It was a 32-bit FNV-1a
checksum first; signing a digest with no collision resistance authenticates
every other preimage that collides with it.)

The encoding hashes the **live** state, not the preallocated slabs, so a root
costs what the book holds rather than what it could hold. It is tagged and
length-prefixed so two different states cannot encode to the same bytes.

### The root is a tree, and it proves parts

`state-root` is the root of an **authenticated tree** over the same encoding,
built with [`kotoba-lang/merkle-sum`](https://github.com/kotoba-lang/merkle-sum)
— an existing zero-dependency portable Merkle tree with inclusion proofs,
rather than a fourth one written here.

`torihiki.state/canonical-leaves` cuts the encoding at the boundaries it
already had, plus one per clearing account, **in the same order**. So

```clojure
(= (canonical-bytes ex) (mapcat :bytes (canonical-leaves ex)))   ; by definition
```

and the bytes underneath did not change. `flat-root` still returns what
`state-root` used to, and the test suite pins it against the published digest
below — the compatibility claim is an assertion now, not a README sentence.

A client can verify one balance without holding the state:

```clojure
(let [p (cm/proof (st/canonical-leaves ex) (cm/account-leaf-id 10))]
  (cm/verify p trusted-root))    ; => true
```

**`state-root` changed value when this landed.** A digest stored before it is
a `flat-root`; comparing the two differs for a reason that is not a
determinism bug, and during a rolling upgrade replicas on either side report
different roots for the same state.

The sums in the tree are all **zero**. A merkle-sum root carries the total of
its leaves, which for an exchange is the obvious prize — proof of reserves —
and this does not claim it: `verify` rejects a negative leaf sum, and
collateral can go negative (`torihiki.liquidation` computes a shortfall from
exactly that case). A total that is only valid while nobody is underwater is
a claim that fails when it matters most. Making it real needs the
non-negativity to be an invariant first.

Still not **incremental**: a root costs the whole state, which is right for
the kilobytes a normal block touches and wrong for a book holding hundreds of
thousands of resting orders.

## The validator set is chain state

`torihiki.validators` (roadmap D2). A chain built with
`:validators {:genesis [...] :epoch-length :min-stake :max-validators}` keeps
its validator set under the state root instead of in a node's source:

- `:validator-register` / `:validator-rotate-key` / `:validator-retire`, signed
  by the witness's **operator account**. The consensus key is separate from
  the account key, so the account can stay cold.
- The active set changes **only at an epoch boundary**: registered, not
  retiring, not jailed, at least `:min-stake` bonded to the operator account,
  largest stake first, ties by name, at most `:max-validators`. Fewer than four
  qualifying keeps the current set — a turn that would leave a group unable to
  tolerate one fault is refused, and the queued requests survive it.
- `:equivocation-evidence` — two different block hashes signed by one
  consensus key at one height in one view, checked against the key that
  witness held in that epoch by the node's `:vote-verify-fn` (the engine has no
  crypto and the vote format belongs to consensus). A proof jails the witness
  and slashes **every** bond behind its operator account, live and unbonding:
  5% to the prover, the rest to the insurance fund. Once per offence.
- Unbonding collateral now stays reserved until collected; before, it was free
  the moment it left the bond, so a validator could unbond and withdraw before
  a slash could reach it.

A chain built without `:validators` is untouched: no section `09` in the root,
and the published digests below do not move.

What this does **not** do yet is make consensus *read* the set. `torihiki-node`
still runs a fixed four; switching `inga` to each epoch's set at the boundary
is the next step.

## The validator set is the oracle

Roadmap D4. On a chain with `:validators`, the publishers are the active set's
operator accounts — nobody configures them, and a validator that leaves the
set stops being read at the boundary. `orc/aggregate-weighted` takes the
stake-weighted median of fresh submissions and publishes only when they hold
**more than 2/3** of the set's weight; below that the oracle is stale and
liquidation stops. The direct `:oracle` setter is refused outright. Each
publisher's deviation from the published price is in `api/market-info`
(`:oracle-deviations`), so a validator persistently far from its peers is
visible to anyone reading the market.

## Upgrades are voted, not deployed

Roadmap D5 (`torihiki.governance`). On a chain with `:validators`, the
protocol version is state. An active-set operator proposes
`{:version v :activation h}` (`v` above the current and scheduled versions,
`h` at least `:notice` blocks away); operators holding more than 2/3 of the
set's weight vote; from block `h` on, `gov/active-version` is `v` on every
replica at once. Proposals lapse after `:ttl`. New rules ship in a binary
gated on the active version, and a node whose binary does not know it must
stop (`gov/supported?`) rather than keep producing roots under rules it lacks.

### Version 2: an order must be one the account can back

Through version 1 nothing checked a perp order against margin. Found from the
terminal on a four-node devnet: a $100k account rested a 50,000,000-lot bid,
a 1,000,000-lot sell filled into it, and the taker was at negative equity the
moment it filled.

From version 2 (`torihiki.order-margin`), positions and orders are valued at
the mark. Per market the requirement is the larger of two scenarios — every
resting bid fills, or every resting ask does —
`IM(|S ± orders| × mark)` plus what those orders would lose against the mark
the instant they fill (a bid above the mark, an ask below it). An order is
refused (`:insufficient-margin`, code 19) unless, after it, equity less bonds
less spot-committed quote covers that requirement — or it does not make the
shortfall any larger. The part of an order that would take liquidity is priced
exactly by reading the book's queues read-only — the account's own orders it
would take net to nothing — and only what would rest counts as resting.
Reduce-only orders and fired triggers are never refused. Nothing opens on a
market that has no mark yet: a market listed without an oracle cannot trade
until it has a price. Free collateral
subtracts the requirement, so what backs a resting order cannot be withdrawn,
transferred, bonded or spent on spot. Scale ladders are checked whole. At the
height version 2 activates, the resting perp orders of any account that cannot
back them — placed unchecked under version 1 — are cancelled. The resting
quantities are a cache derived from the books (outside the root, rebuilt on
restore, kept from the queues rather than the block's fill buffer), so a
version-1 chain's state and roots are unchanged.

### Version 5: a market can close

From version 5 (`torihiki.session`) a market may carry a `:class` (crypto, fx,
equity, commodity), a `:status` (trading, halted) and weekly `:session` hours in
UTC minutes, set by `:list-market` and `:amend-market` and committed to the
root. While a market is not trading, orders, scale ladders, TWAPs and funding
are refused (`:market-closed`, code 25), and triggers, TWAP slices and
liquidations wait. Cancels work, and so does an amend that only shrinks an
order. The oracle keeps moving the mark; the first block that trades again
liquidates whoever the gap left short, and a loss beyond the collateral follows
the same path as any other bad debt. Daylight saving is not modelled.

### Version 6: interest, dividends and splits

From version 6 (`torihiki.corporate`) a market may carry a `:carry-rate`: what a
long pays a short per hour, charged with the funding, negative when the short
pays, at most the funding cap. The listing authority has two new transactions,
both taken only while the market does not trade (`:market-open`, code 26,
otherwise). `:dividend` pays every long `:amount` ticks a lot out of the shorts.
`:split-market` moves every position into another listed, empty market with the
same rules, at `:ratio` new lots for one old and an unchanged cost basis; the
old market never trades again and its orders can only be cancelled. All three
sum to zero, and an amount that would not is refused. Reverse and uneven splits
are not modelled. Nothing here reads a rate or an event from outside.

## The bridge: collateral that came from somewhere

Roadmap D3. `contracts/src/TorihikiBridge.sol` (Foundry, `cd contracts && forge test`)
escrows the collateral token on an EVM chain under the control of torihiki's own
validator set, in the shape of Hyperliquid's Bridge2:

- `deposit(account, amount)` escrows and emits `Deposit`. No relayer is trusted:
  validators attest the event and the engine credits on a supermajority.
- A withdrawal pays only with EIP-712 signatures from **more than 2/3** of the
  contract's validator power, and only after `disputePeriod`. Any single
  validator can `pause()`; only a 2/3 quorum can `unpause`, `invalidateWithdrawal`
  or raise the deposit cap.
- The set names its successor (2/3, after the same dispute period). No owner, no
  admin key, no proxy. Validator keys there are secp256k1 bridge signers.

The engine side is `torihiki.bridge` (the same EIP-712 digests, pinned against
the contract and against `cast`; contract events → attestations) and **bridge
mode**: an exchange built with `:bridge {:contract :evm-chain-id :asset}` (which
requires `:validators`) refuses `:deposit` from everybody, refuses an owner's
`:withdraw-cancel` (the claim may already be signed — cancelling it would pay
twice), requires a `:dest` on every withdrawal, and counts attestations only
from active-set operators holding more than 2/3 of the set's weight.

Not done: the node's watcher/signer/relayer, publishing the reserves equation
per block, an external audit, and a testnet deployment.

### Holochain-free Kotoba + Awai L1 <-> EVM anchor adapter (`AWAI-4707`)

This repository carries **zero Holochain runtime or wire dependencies**
(`holochainDependency: false`, verified by `osdk/evm-anchor.mts`
`auditRepositoryHolochainFree` across `deps.edn`, `nbb.edn`, `package.json`,
`osdk/package.json`, `contracts/foundry.toml`, `contracts/src/*`,
`src/torihiki/evm*`, and `osdk/ontology.mts`).

The minimal `MonItoAnchor`-aligned receipt/anchor adapter spans three layers
with `cast`-pinned Keccak-256 `opHash` and event topic vectors:

- Solidity: `contracts/src/MonItoAnchorAdapter.sol` + `contracts/test/MonItoAnchorAdapter.t.sol`
- Portable Kotoba (`.cljk`, JVM + ClojureScript/nbb): `src/torihiki/evm/anchor.cljk` + `test/torihiki/evm_anchor_test.cljk`
- Palantir OSDK (`.mts`): `osdk/evm-anchor.mts` + `osdk/evm-anchor.test.mts` (projects receipts into `BridgeSettlement` via `VALIDATE_ONLY` -> `VALIDATE_AND_EXECUTE` and tests live against loopback `anvil` chain ID `31337`)

Safety bounds are enforced fail-closed: `authorityFromCidAllowed: false`
(`Data != Authority`), `realMoneyEnabled: false`, `mainnetAllowed: false`,
loopback `anvil` `31337` test-only profile (never port `8788`). Real funds,
mainnet deployment, and production validator genesis remain
`requiresOwner: true`.

## Identity, and the authority it costs

An account id is a function of its key (`torihiki.address/derive`), which is
what stops a proposer front-running a registration and also means a rotated
key is a different account with none of the positions. `torihiki.principal`
is the recovery path, and it is the one place in this engine where somebody
other than the holder can move an account, so it is worth reading as a trust
question rather than a feature.

Three bounds, and each of them is a refusal somewhere in the code:

**Opting in takes the account's own signature.** `:principal-claim` is the
holder naming a principal; `:principal-confirm` is the controller naming the
same account and the same principal. Neither party can do it alone, so
squatting somebody else's principal buys nothing and the controller cannot
enrol accounts that never asked. **An account that never claimed and confirmed
can never be rotated, whatever the controller does.**

**The controller proposes; it does not take.** `:principal-rotate` queues
`{:pubkey ... :effective <height>}` and `rotation-delay-blocks` later the
block applies it. In between the account's own key can send
`:principal-rotate-cancel`. Only that account — the controller cannot cancel
on the holder's behalf, and neither can anyone else.

**The window is visible.** `/account` reports `:principal`,
`:pending-rotation` and `:rotation-delay-blocks`. A veto nobody can see is not
a veto: without it a holder learns their key was replaced by being refused
`:wrong-key` on their own account, which reads as a permissions problem rather
than as a takeover.

### What this does not defend against

The delay answers a rogue or compromised controller. It does not answer a
stolen key: whoever holds the current key can cancel, so a thief can refuse a
legitimate recovery. Those are different attacks and this closes one of them.
A chain that wants the other answer sets `rotation-delay-blocks` to 0, and
then `/account` says `0` rather than leaving it to be inferred.

Nothing here removes the authority — key recovery IS the authority to replace
a key. What the delay buys is that the authority is answerable, on-chain,
before the fact.

The delay and every queued replacement are under the state root. Two replicas
disagreeing about the window would mature the same rotation at different
heights, which is two different owners for one account.

## Kotoba

`torihiki.fixed` exists twice: `src/torihiki/fixed.cljk`, and
`kotoba/torihiki/fixed.kotoba` compiled by `amu` with no JVM anywhere on the
path.

The whole public surface moved, all fourteen exports, because superproject Q9
does not accept a decision core as a migration unit -- a predicate lifted out
of a namespace is compiler research, not a component. What it does accept is
what this is: a namespace's full public surface and its transitive closure,
which for this one is nothing.

```bash
AMU_HOME=<kotoba-lang/amu> KOTOBA_CHECKOUTS=<siblings> \
  kbb --backend sci --classpath "$(kbb --backend sci script/nbb-classpath.cljk)" script/kotoba-parity.cljk
# fixed: 38 cases, 0 drift
# fixed/result: 20 cases, 0 drift
```

It compiles JVM-free to **wasm32 and aarch64-macos**. The wasm is executed --
through `amu`'s own shipped `browser-host.mjs`, not a host written for the
test, which would be a stub of the thing under test -- and every export is
compared against `src/torihiki/fixed.cljk`. **The native artifact compiles and was not
run**, so nothing here claims it agrees.

### The book, native, without a JVM

`kotoba/torihiki/book.kotoba` is the matching engine -- place, cancel,
reduce-to, cancel-all, best, next-occupied, impact-price and the read views --
compiled by `amu --jvm-free` to aarch64 machine code and run under amu's
`kexe_loader`. `kotoba/torihiki/book_bench.kotoba` drives it with the JVM
bench's workload op for op (same LCG, seed, mix and ring):

```bash
AMU_BIN=<kotoba-lang/amu>/bin/amu kbb --backend sci script/native-bench.cljk 10000000
```

| | placed | cancelled | resting |
|---|---|---|---|
| `.cljk` book, 1,000,000 ops (JVM bench) | 450,909 | 153,767 | 223,196 |
| Kotoba book, native, same tape | 450,909 | 153,767 | 223,196 |
| `.cljk` book, 10,000,000 ops (JVM bench, same day) | 4,501,961 | 2,918,203 | 839,431 |
| Kotoba book, native, same tape | 4,501,961 | 2,918,203 | 839,431 |

2026-09-23, 10 cores, load average 15-37 from other sessions: **10,000,000
operations in 1.56 s net, 156 ns/op, 6.4M ops/sec**, best of 3 (the three
were within 1%). The generator runs inside the timed loop here, where the JVM
bench builds its tape before the clock starts, so the comparison leans against
the native side. The JVM bench on the same machine the same hour measured
146,816 ops/sec at 1,000,000 and 95,721 at 10,000,000.

The 10,000,000-op figures at the top of this README say 4,501,960 placed, one
fewer: that bench counted a placement only when the id was POSITIVE, and the
first order into slot 0 at generation 0 has id 0. The current bench counts it,
and so does this one. Book only, like the JVM bench -- not the axis
Hyperliquid's figure is on (see [Against Hyperliquid](#against-hyperliquid)).

The script refuses to print a time (exit 1) unless the native run reproduces
the `.cljk` counts at 1,000,000 operations, and answers exit 2 when it cannot
run at all. Both were fired: a seed moved by one (449,978 placed), and an amu
whose gate predates the change below.

What it took, and why it is one vector:

- **Every write is `vector-assoc!`, a store in place.** kotoba-sema admits
  that only when the handle is dead afterwards. It used to COUNT uses, so a
  book -- which reads several fields and then writes -- could not be written
  at all (superproject ADR-2609010500's second wall). It now decides in
  evaluation order: reads before the store are fine, anything after it is
  refused (kotoba-sema 3fdaefb6 and ed3bb7c5, which also closed two ways a
  read after a store had been admitted: inside `when`, and inside `->`).
- **One `:vector-i64` with a header of offsets**, because a function takes at
  most five parameters and one book operation touches up to eleven fields.
  That is the first wall of ADR-2609010500 and it still stands.
- The other two walls do not bind on native: tail recursion is a loop
  (100,000,000 iterations in 0.12 s), and the item limit is a per-run budget
  (`KEXE_VECTOR_ITEMS`; one vector may hold 2^24 items).
- Checked two ways beyond the counts: the same module with every
  `vector-assoc!` turned into the copying `vector-assoc` gives identical
  results on a small book (12 comparisons, cancels exercised), which is what
  checks the functions the gate does not.

Not here yet: `snapshot` / `restore`, and everything above the book
(clearing, funding, liquidation, auth, the state root). The `.cljk` book
stays the engine and the oracle (Q9); nothing calls the Kotoba one yet.

### Two differences, both intended

**`check` became `checked` and returns `[:result :i64 :i64]`.** Kotoba forbids
untracked control effects permanently, so the refusal is a value. The name
changed with the shape: a caller that missed the change would otherwise get a
result handle where it expected an integer, and store it.

**The three constants became accessors.** A namespace export list naming a
`def` is refused, so `i53-max` is now `(i53-max)`. A real shape change for a
consumer, and the reason the whole surface still has every name it had.

### And one the migration found

`div-round-half-up` did its arithmetic through `Math/abs` on a **double** and
came back with `long` -- inside a namespace whose own docstring says there is
no floating point anywhere on the state-transition path, because two
validators disagreeing on the last bit of an f64 produce different state roots
and the chain halts. Every value it handles is inside the i53 domain, where
f64 is exact, so the parity table agrees on all 38 cases and the defect was
latent rather than live. The guarantee was still written and not kept. The
Kotoba version is integer throughout.

### The oracle stays

Q9's rollback policy is explicit: `:oracle-retained-until-soak`,
`:old-source-deletion-forbidden-before-soak`, and cutover is a consumer
choosing the new source rather than a rename. Nothing in this repository calls
the Kotoba build yet. `src/torihiki/fixed.cljk` is what the engine runs.

## Platform

`.cljk` (formerly `.cljc`) throughout. The JVM path is the one that meets the throughput target;
the ClojureScript path exists so a browser or a Worker can replay and verify a
block without trusting a validator. `torihiki.slab` documents the one place
they differ (`long[]` versus `Float64Array`) and why the i53 domain makes them
bit-identical anyway.

**Verified, not assumed** — the two runtimes are checked against each other:

```bash
script/jvm-parity.sh                              # the JVM half (renamed-copy recipe)
KOTOBA_CHECKOUTS=<dir-of-sibling-checkouts> \
  script/nbb-parity.sh                            # the ClojureScript half (nbb)
# both must print
#   FLAT ROOT   b4322bedd406112e6c2c7339e93d646eb7852959def143901961b3be4f43445a
#   STATE ROOT  d1ebb9d30cd51516c14bc9e3c0007d806b423e33cd3bd64200362c7e7e3aed7f
#   PROOF a 10 verifies  true
```

That check earns its place. A JVM-side optimization — reading the `Book`
record's fields with direct interop rather than keyword lookup — silently
broke the ClojureScript path completely: `(.-lvl_head b)` does not fail there,
it returns `undefined`, and the failure surfaces much later as an array read
on nothing. The JVM suite could not observe it, and for a while the claim
above was simply false. Run `:parity` after touching `slab` or `book`.

Why not `.kotoba`, given this workspace's runtime priority? Because as of
2026-08-01 the native backend cannot host this: records are rewritten into
stack slots at codegen time and cannot cross a function boundary, there is no
provider or capability mechanism at all, and the recursive value work is still
ahead. `.cljc` was the honest choice then (the sources have since been
renamed `.cljk`), and the migration target is recorded rather than assumed.

## What is not here

- **Consensus.** Blocks are produced and ordered by ONE writer; nothing is
  agreed. `kotoba-lang/engi`
  holds chained-HotStuff safety rules and stake/slashing logic; its pacemaker,
  view change, p2p, and signature aggregation do not exist yet.
- **Networking, persistence, an API.** The log describes itself; it does not
  store itself.
- **Real signatures.** The signing seam is implemented and tested with a
  stand-in signer. Wiring an actual key is a caller's job and has not been done.
- **Multi-market.** The structure is a map of books keyed by market id, but
  only the single-market case has been run.
- **An oracle.** `:oracle` transactions carry an already-agreed price;
  aggregating validator submissions into that price is a consensus-layer job.

## Test

Both runtimes, and the counts must agree:

```bash
script/jvm-test.sh                             # the JVM (renamed-copy recipe)
KOTOBA_CHECKOUTS=<dir-of-sibling-checkouts> \
  script/nbb-test.sh                               # ClojureScript on nbb, no JVM
```

`kbb -M:test` runs the same suite on the kbb engine (also ClojureScript —
it prints "the JVM runner named by the alias does not exist on this
engine"; measured 2026-10-24). The three legs print the same counters or
one of them is wrong.

The two benchmarks (`:bench`, `:bench-hl`) run on the JVM only; see
[Running either benchmark](#running-either-benchmark).

Measured 2026-10-24 at `5589b4c` (+ this leg), all three printing **502
tests / 3504 assertions, 0 failures** (the last in-tree citation was
"325 tests / 847 assertions" measured 2026-08-31 at `96ac270`).

**The ClojureScript run is the one that matters most, because it is the one
that ships.** `torihiki-node` compiles this engine to a Worker bundle and a
validator executes those bytes; the JVM suite is the one nobody deploys.
Until `script/tests-on-nbb.cljk` existed, the ClojureScript path asserted
`script/loads-on-nbb.cljk` (every namespace can be *required*) plus
`torihiki.parity` (two digests) and nothing else.

It found something immediately. `test/torihiki/thorchain_test.cljk` built its
Ethereum-log fixture with `(int c)` over a character, which is 84 on the JVM
and **0** in ClojureScript -- so on the runtime that deploys, four assertions
about reading a deposit out of a log were passing over a memo of nul bytes.
`decode-deposit-data` itself was correct there all along and is now checked
by a fixture that encodes real bytes, under a floor that fails first and says
so. The benchmarks still need the JVM; nothing else does.

`script/nbb-classpath.cljk` builds the classpath from the `deps.edn` pins
rather than from sibling checkouts, which sit at whatever commit `west` last
moved them to -- on 2026-08-31 all three were at a different commit than the
pin. It exits 2 naming a dependency it cannot resolve, rather than printing a
short classpath.
