# Q&A — the answers to have ready

**Is RSA broken?**
No. Nobody has publicly factored RSA-2048. On 2 Dec 2026 NSA, CISA and ONCD said frontier AI labs privately reported findings that affect some cryptography in use, with no immediate, widespread threat; on 3 Dec the UK NCSC confirmed a valid discovery. Neither named the algorithms. Our point: you can't know which signature algorithm goes next, so you need to be able to change it.

**Then isn't this speculation?**
That a discovery exists is confirmed by two governments. Which algorithm it hits is not public, and we don't guess. The design response is the same for any algorithm: be able to switch without stopping payments.

**Doesn't KMS/HSM save us?**
It protects a key from theft, not from factoring. The modulus is public; if it can be factored, the private exponent follows regardless of where the key is stored.

**Why ES256 and not RSA-3072?**
RSA-3072 rests on the same maths as RSA-2048, so it buys time, not safety. ES256 rests on a different problem (elliptic-curve discrete log), so a factoring break doesn't touch it. The demo uses a real P-256 key.

**Some reports say the NSA flagged P-256. Isn't ES256 a bad target?**
Those reports aren't confirmed by a primary source. But that's our point: the target can change again. ES256 is the demo's target and the switch takes any algorithm. The production target in slide 4's plan signs with classical and post-quantum together, both required, so one half falling doesn't break the signature.

**Is the Transition position "hybrid"?**
No, and we don't call it that. Transition accepts *either* signature, old or new, so every system keeps working while you migrate. Real hybrid means two signatures that must *both* verify (slide 4's "sign twice"): it fails only if both algorithms fail. That's the production target, because the post-quantum replacements are young.

**What exactly is the backend flag?**
One switch per system with three positions: old only, accept either, new only. On slide 5 the switch is live on the payment-confirmation check. The other rows (`tls.hybrid`, `vault.kek=dual`, `webhooks.verify=dual`, `legacy.quarantine`) are the plan for the rest of the stack. Turning it back to old restores the old path. Require new only when telemetry shows every consumer can check the new signature.

**Is Transition safe?**
It's a bridge, not a destination. The old signature still verifies, so the old forgery still passes: the demo shows it. That's the risk you accept while you migrate, and you close it by requiring the new signature and retiring the old key.

**What must a provider actually change?**
Key inventory, dual issue, API contracts, deprecation policy, customer migration. The algorithm is the easy part; the key lifecycle and the contract are the hard part.

**What about cards and ATMs?**
They cannot be patched in the field. Firmware signatures and roots of trust must be decided when the hardware is bought; that's standard migration guidance.

**Is this Stripe's job or the bank's?**
Both ends. The bank owns the inventory, the vault, the cutover and the evidence; the provider owns the rail and the contracts.

**What did AI do?**
Two public things. On 30 Nov 2026 Anthropic published an AI-found quantum attack on structured lattices, the maths behind ML-KEM and ML-DSA: theoretical, impractical at real parameters, but it lowers long-term confidence. CIRG's assessment also notes classical, slightly subexponential lattice attacks, far too slow to threaten real keys. Separately, the government disclosures of 2–3 Dec are classified: no details.

**So is post-quantum crypto broken too?**
No. Nobody has a practical attack on ML-KEM or ML-DSA, and no standards body has changed its guidance. That's why the production target is hybrid: classical and post-quantum signatures together, both required, so an attacker has to break both.

**Never say**
"RSA is broken", "ML-DSA is broken", "P-256 is broken". There is no public evidence for any of them. Say: governments confirm new findings; nobody outside knows which algorithms; so build the switch.

**What is original?**
The reframing: the next break may be a new idea, not a quantum computer, so the deadline isn't 2035, it's whenever someone has the idea. The answer isn't a better algorithm; it's the ability to change algorithms without stopping payments. The flag is where that happens.

**What would you build next?**
An automated CBOM and a policy engine that rotates an algorithm the way you rotate a certificate.

**Stripe webhooks are signed with HMAC, not RSA. Who actually signs with a public key?**
Open banking does: payment-status messages and consents are signed with JWS and eIDAS certificates, and many providers publish public keys (JWKS) for their tokens. HMAC uses a shared secret, a different risk. Our demo models a provider that signs confirmations with a public key, like those.

**Why does the store trust the confirmation instead of calling the bank's API?**
That API call is also trusted only through signatures (TLS certificates). The same break applies one layer down.

