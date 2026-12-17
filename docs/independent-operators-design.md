# Independent operators, per-operator keys and accounts, refund and dispute

Status: proposed
Date: 2026-12-17
Scope: `torihiki` (engine), `torihiki-node` (validator), and the ctr-x402-v1 operations
Handan scope: `codex:oac-maturity-torihiki-infra` (Orca Bot item 1234, lane P2)
Related: [`decentralization-roadmap.md`](decentralization-roadmap.md) phase D2; network-awai-apex
`ontology/domains/torihiki.kotoba` (ctr-x402-v1 operations, item 1232) and `ontology/domains/tsuka-kawase.kotoba`
(operator set rule, item 1221); cloud-itonami/itonami ADR-0032 (31337 multi-operator rehearsal).

This document says exactly what has to change for the chain to accept operators that are not us, and for the
ctr-x402-v1 refund and dispute operations to be chain transactions. It separates what an agent can build and test
without anybody's real key from what only the owner can do.

## 1. Where things stand

| Piece | State on `main` |
|---|---|
| Validator set as chain state | Done in `torihiki.validators` (torihiki-core): `register`, `rotate-key`, `retire`, epoch boundaries, `min-set-size` 4, stake-weighted `supermajority?`. |
| Equivocation slashing | Done: `:equivocation-evidence` with the node's `:vote-verify-fn`. |
| Keys | Not done. `torihiki-node` holds `W1_KEY` ... `W4_KEY` as secrets of one Cloudflare account. Whoever holds the account signs as a quorum. |
| Genesis | Not done. The genesis set is a list in source, written by us. |
| Operator accounts | Partly. A validator names an operator account whose bond is its weight, but all four accounts are ours. |
| Refund and dispute | Not on chain. Designed and rehearsed on 31337 in itonami (ADR-0032); declared as ctr-x402-v1 operations in apex `torihiki.kotoba`. This change adds the engine state machine `torihiki.escrow`; it is not wired to transactions yet. |

So the engine already accepts a changing set. What is missing is that every key in the set is held by one party.

## 2. Operator identity

An operator is four things, and no two operators may share any of them:

| Field | What it is | Where it lives |
|---|---|---|
| `witness` | The name consensus uses (`[a-z0-9-]{1,32}`). | Chain state (`:validators`). |
| consensus key | Ed25519 key that signs votes. Generated on the operator's own host. | The operator's keystore only. The chain holds the public key. |
| operator account | The account whose bond weighs the validator, bound to its own account key. With `derive-fn`, the account id is derived from that key (README "Which id a key may claim"), so nobody can bind it first. | Account key in the operator's keystore (cold); the chain holds the binding. |
| bond | Collateral bonded to the operator account (`:bond`, `unbond-delay-blocks`). | Chain state. |

Rules the chain already enforces (`torihiki.validators`, torihiki-core):

1. A consensus public key is used by at most one validator (`pubkey-in-use?`), at genesis and on `register`.
2. An operator account runs at most one live witness (`operates-live-witness?`; at genesis "an operator account
   running two witnesses" is refused), so one bond cannot hold two seats.
3. Registration, rotation and retirement are by the operator account itself (`:account` is the envelope signer) and
   take effect at the next epoch boundary; fewer than 4 qualifying validators keeps the old set.

What the chain cannot enforce, and the ceremony below has to: that the consensus key and the account key are
different keys held by different hosts, and that two accounts are not the same party.

## 3. Genesis ceremony (replaces the list in source)

1. Each operator generates its consensus key and account key on its own host, in its keystore. Nothing is
   generated for it.
2. Each operator publishes an entry `{witness, consensus-pubkey, account, account-pubkey}` signed by both keys.
3. Anybody assembles the genesis document: the entries sorted by `witness`, the chain id, `default-params`, the
   initial bonds and the code version. Its digest is SHA-256 over the canonical bytes.
4. Each operator signs the genesis digest with its consensus key. A node starts only when every listed operator's
   signature over that digest verifies (`vals/init` is called with the verified list).
5. The genesis document and its signatures are published next to `/.well-known/torihiki`.

Our own operators must hold less than one third of the genesis stake (roadmap D2 gate).

## 4. Node changes (`torihiki-node`)

1. A validator process loads exactly one consensus seed, from the local keystore path named by `SEED_PATH` (file
   mode 0600, or the host keystore). It refuses to start when a `W*_KEY` Worker secret or a second seed is present.
2. The peer list and the active set come from chain state at the current epoch, never from source.
3. The Worker / Durable Object keeps only the read cache and `/tx` relay (roadmap D1 step 3); it holds no key.
4. Vote verification (`:vote-verify-fn`) uses the key `vals/key-at` returns for the vote's epoch.
5. `/head` reports `operators-independent: true` only when no two active validators' consensus keys were generated
   on the same host, attested by each operator, and our stake is under one third. Until then it stays false.

## 5. Refund and dispute as transactions

`torihiki.escrow` (this change) is the pure state machine. Wiring it adds one transaction kind per ctr-x402-v1
operation of apex `torihiki.kotoba`:

| Tx kind | Signer | Fields | Applies when |
|---|---|---|---|
| `:escrow-hold` | payer | `case-id payee amount` | case id unused, amount > 0, payer's free collateral >= amount (moved to the case) |
| `:escrow-release` | payer | `case-id amount` | not disputed, amount <= remaining |
| `:refund-request` | payer or payee | `case-id refund-id amount` | within 30 days of the hold, not disputed, amount <= remaining; `refund-id` is the idempotency key (replay is a no-op, reuse with other fields is refused) |
| `:refund-approve` | operator account of an active validator | `refund-id` | request open, first approval by this account |
| `:refund-execute` | anybody | `refund-id` | approvals of accounts still in the active set reach `supermajority?`, amount <= remaining, not disputed |
| `:refund-withdraw` | requester | `refund-id` | request open |
| `:dispute-open` | payer | `case-id` | within 30 days of the hold, something remains, no open dispute; freezes the case |
| `:dispute-evidence` | payer or payee | `case-id digest` | dispute collecting; SHA-256 hex, no duplicates (the evidence itself stays off chain) |
| `:dispute-propose-ruling` | operator account | `case-id refund` | dispute collecting, refund <= remaining; records the ruling value (case, remaining, refund, sorted evidence) |
| `:dispute-approve-ruling` | operator account | `case-id ruling` | the approved value equals the recorded ruling |
| `:dispute-rule` | anybody | `case-id` | within 14 days of opening, the ruling still describes the case, approvals reach `supermajority?`; refund part to the payer, the rest released to the payee |
| `:dispute-withdraw` | payer | `case-id` | dispute open; the case is held again |
| `:dispute-expire` | anybody | `case-id` | more than 14 days since opening without an applied ruling; everything remaining is refunded to the payer |

Wiring work, in order:

1. `torihiki.api/validate-shape`: a shape per kind (integer amounts in `fx/in-domain?`, ids bounded strings,
   digests 64 hex). Every kind goes through `api/store-tx-shape` before any field is used, like every other kind.
2. `apply-tx*` methods calling `escrow/apply-op` with `{:member? #(some? (vals/member-of-account ex %))
   :quorum? #(vals/supermajority? ex %)}` and `:ts` from the block. `:escrow-hold` also moves the amount from the
   payer's free collateral into the case (`cl/transfer`-like, refused when free collateral is short), and
   release / refund / ruling credit the payee or payer from the case, inside the chain only.
3. `:escrow` joins the committed state (`canonical-bytes`, snapshot round-trip) and the totality tests
   (`apply_totality_test`, `money_totality_test`): no kind may throw, and released + refunded <= held for every
   case after every block (`escrow/invariant-errors` empty).
4. apex `torihiki.kotoba` stays the canonical list: a drift test compares the tx kinds with its `Sosa` rows.

Payout out of the chain stays disabled; it belongs to the bridge (roadmap D3), and a real refund is the owner's.

## 6. What an agent can do now, without anybody's real key

- `torihiki.escrow` and its test (`test/torihiki/escrow_test.cljk`, 4 tests, 36 assertions): this change.
- Steps 1 to 4 of section 5, with generated test keys only.
- A local 4-validator devnet test where each validator process generates its own seed in its own directory and the
  genesis ceremony of section 3 runs with those test keys. It depends on the D1 stall fix.
- Section 4 step 1 (one seed per process, refuse `W*_KEY`) in `torihiki-node`, tested with generated keys.

## 7. requiresOwner: true

- Recruiting operators that are not us, and any agreement with them (contract, jurisdiction, hosting).
- The production genesis document and our own signature over it; our stake level.
- Removing `W1_KEY` ... `W4_KEY` from the Cloudflare account and redeploying `torihiki-node` (production change).
- Any real collateral, bridge, payout or real refund (tsuka-kawase `HoritsuKakunin` money-transmission, e-money,
  consumer-refund rows).
- Flipping `operators-independent` to true in production.

Until these land, the deployment stays "devnet, single operator" and must be described that way.
