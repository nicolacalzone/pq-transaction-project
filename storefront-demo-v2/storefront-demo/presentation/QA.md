# Q&A — the answers to have ready

**Is RSA broken?**
No public break. Reporting says RSA-2048 is intact. On 2 Dec 2026 ONCD, NSA and CISA said frontier labs disclosed discoveries affecting cryptography in use; on 3 Dec the UK NCSC confirmed a valid discovery. The point is capability, not a specific break: assume the seal is next.

**Then isn't this speculation?**
The capability is confirmed by two governments. The step from "some algorithms" to "assume RSA is next" is our inference, labelled. The design response is the same either way.

**Doesn't KMS/HSM save us?**
It protects a key from theft, not from factoring. The modulus is public; if it can be factored, the private exponent follows regardless of where the key is stored.

**Why ES256 and not RSA-3072?**
RSA-3072 is a stopgap: it buys time, not safety. ES256 rests on the elliptic-curve discrete log, which an RSA factoring break does not touch. The demo uses a real P-256 key.

**Why hybrid?**
The replacements are young. A hybrid fails only if both halves fail. During the transition, verify both.

**What exactly is the backend flag?**
One switch per system: accept the hybrid state. `tls.hybrid`, `vault.kek=dual`, `webhooks.verify=dual`, `tokens.verify=[RS256,ES256]`, `legacy.quarantine`. Off restores the old path; on accepts both. Enforce only when telemetry proves every consumer can verify the new seal.

**Is hybrid safe?**
It is a window, not a destination. The old seal still verifies, so the old forgery still passes. That is the risk you accept while you migrate; you close it by enforcing and retiring the old key.

**What must a provider actually change?**
Key inventory, dual issue, API contracts, deprecation policy, customer migration. The algorithm is the easy part; the key lifecycle and the contract are the hard part.

**What about cards and ATMs?**
They cannot be patched in the field. Firmware signatures and roots of trust must be decided at acquisition — the NSA's own warning.

**Is this Stripe's job or the bank's?**
Both ends. The bank owns the inventory, the vault, the cutover and the evidence; the provider owns the rail and the contracts.

**What did AI do?**
CIRG cites a classical, slightly subexponential attack on structured lattices enabled by OpenAI's refutation of the Exponential Time Hypothesis. It is a mathematical result, not a machine. Details are classified.

**Never say**
"RSA is broken." There is no public evidence. Say: the capability to find breaks is here; assume RSA is next.

**What is original?**
The reframing: a break is an idea plus compute, both now on demand — so the deadline is now, not 2035. The answer is not a better algorithm; it is the ability to change algorithms. The flag is the seam.

**What would you build next?**
An automated CBOM and a policy engine that rotates an algorithm the way you rotate a certificate.
