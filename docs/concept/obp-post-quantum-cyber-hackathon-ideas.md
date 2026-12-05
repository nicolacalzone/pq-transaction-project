# Post-Quantum & Cyber-Resilient Hackathon Ideas on Open Bank Project (OBP)

A curated collection of hackathon project concepts built on top of the **Open Bank Project (OBP)** API, addressing Post-Quantum Cryptography (PQC) migration (NSA CNSA 2.0, EU Coordinated PQC Roadmap / DORA) and modern AI/Agentic banking threats.

---

## Part 1: Post-Quantum Cryptography (PQC) & Cyber Risk Concepts

### 1. Post-Quantum Payment Signing Gateway (ML-DSA Wrapper)
* **The Risk:** Open Banking payment initiation (`Transaction Requests`) relies on classical JWS/JWT signatures (e.g., ES256 or RS256) for non-repudiation. As classical asymmetric cryptography weakens against quantum adversaries, attackers could forge payment authorizations or repudiate past transfers.
* **The Build:** Create an API middleware proxy in front of OBP's `Transaction Requests` endpoints. Before forwarding a payment to OBP, the gateway generates a dual-signature (classical + **ML-DSA-87**), verifies the quantum-resistant signature, and stores the ML-DSA signature hash inside OBP's **Transaction Metadata / Comments** field as an immutable audit trail.
* **Demo Hook:** Show a side-by-side comparison of a standard OBP transfer vs. a "CNSA 2.0-Hardened Transfer," complete with a live verification badge reading the ML-DSA proof back from the OBP ledger.

### 2. "Harvest-Now, Decrypt-Later" (HNDL) Financial Exposure Scorer
* **The Risk:** Adversaries are already harvesting encrypted network traffic today to decrypt once quantum capabilities mature. Financial records—such as mortgage details, recurring payroll counterparties, and IBAN histories—remain sensitive for decades.
* **The Build:** Build a cyber-risk analytics dashboard that pulls live account, counterparty, and transaction data from OBP's sandbox, inspects the active TLS handshake and JWT algorithms used in the session (inventorying dependencies and detecting weak cryptography in live traffic), and calculates a **"Data Shelf-Life vs. Cryptographic Expiry" risk score** for each API consumer.
* **Demo Hook:** Flag high-value OBP endpoints (such as bulk transaction exports or KYC identity endpoints) negotiating classical ECDHE/RSA handshakes and output an automated Cryptographic Bill of Materials (CBOM).

### 3. Quantum-Safe Third-Party Provider (TPP) Consent Vault
* **The Risk:** Under Open Banking (PSD2/FAPI), Third-Party Providers (TPPs) rely on eIDAS/QWAC certificates and OAuth2 tokens to access user accounts, requiring a transition to post-quantum certificate authorities and key exchanges.
* **The Build:** Use OBP's `Entitlements` and `Views` APIs to manage fine-grained data access, replacing standard OAuth token exchange with a **hybrid PQ/T (Post-Quantum/Traditional) key agreement** using `ML-KEM-1024`.
* **Demo Hook:** Simulate a rogue TPP attempting to intercept or replay an OBP consent token, demonstrating how hybrid ML-KEM session encapsulation blocks unauthorized account view access.

### 4. Dynamic "Crypto-Agility" Circuit Breaker for High-Value Transfers
* **The Risk:** Financial institutions cannot upgrade every legacy core banking system overnight and must triage and isolate systems that remain on classical cryptography.
* **The Build:** Build a real-time risk engine monitoring OBP transaction streams. When a transaction exceeds a dynamic risk threshold (e.g., high transfer amount, new international counterparty, or legacy TLS 1.2 client connection), the engine automatically triggers an OBP `View` revocation or places a hold until the user completes a **post-quantum hardware-key challenge** (simulated WebAuthn + ML-DSA).

---

## Part 2: Bleeding-Edge Concepts (Agentic AI, DORA Compliance & Zero-Knowledge Proofs)

### 5. Quantum-Safe Agentic Banking Gateway (MCP + ML-DSA Intent Proofs)
* **The Modern Threat:** Autonomous AI agents connecting directly to bank APIs via the **Model Context Protocol (MCP)** face a dual threat: **indirect prompt injection** (where a malicious invoice or transaction note hijacks the agent) and **"Harvest-Now, Forge-Later"** attacks against classical agent-to-bank authentication tokens.
* **The Build:** Place an intelligent security proxy between an AI agent and OBP's MCP server. Whenever an agent calls OBP's `Transaction Requests` endpoint, the gateway:
  1. Runs a fast semantic guardrail verifying that the payment matches the user's original signed intent (blocking prompt-injected IBAN swaps).
  2. Cryptographically binds the user's intent, the agent's identity, and the OBP payload into a **hybrid ML-DSA-87 + Ed25519 signature** before executing the transfer.
* **Live Demo:** Demonstrate a red-team attack where a hidden prompt inside an incoming OBP transaction comment tries to trick the user's AI assistant into draining funds—and show the gateway's ML-DSA intent verifier blocking it in real time.

### 6. Autonomous DORA & EU PQC Readiness Co-Pilot (Live CBOM + Remediation Agent)
* **The Modern Threat:** Under EU DORA and the EU Coordinated PQC Roadmap (requiring national PQC inventories and risk assessments), banks must map third-party cryptographic dependencies—yet the vast majority of institutions lack visibility into vendor PQC readiness.
* **The Build:** Build an AI security agent that continuously audits an OBP deployment's API endpoints, third-party consumer certificates, and TLS ciphers. It automatically generates a **CycloneDX Cryptographic Bill of Materials (CBOM)**, scores each endpoint's HNDL exposure based on transaction sensitivity, and opens an automated Pull Request or gateway config patch upgrading weak routes to **ML-KEM-1024** hybrid TLS.
* **Live Demo:** Run a live scan against an OBP sandbox instance, watch the agent discover classical RSA/ECDSA endpoints, map them to DORA ICT third-party risk articles, and auto-remediate the gateway configuration.

### 7. Zero-Knowledge + Post-Quantum Compliance Proofs for Open Banking
* **The Modern Threat:** Open Banking often forces users to share raw transaction histories with third parties to prove creditworthiness or AML compliance, creating "Harvest-Now, Decrypt-Later" honeypots if those data streams are intercepted.
* **The Build:** Instead of streaming raw OBP account transactions to a lender or fintech app, build a local service that fetches the user's OBP balance/income history and generates a **quantum-resistant Zero-Knowledge Proof (zk-STARK)**—relying on collision-resistant hashes rather than quantum-vulnerable elliptic curves—proving *"User has >€3,000/month recurring income for 6 months"* without exposing IBANs or merchant names.
* **Live Demo:** Show a third-party lender verifying a borrower's solvency via OBP data with zero Personally Identifiable Information (PII) transmitted over the wire.

### 8. "Crypto-Agile" Deepfake & Agent Fraud Circuit Breaker
* **The Modern Threat:** Attackers increasingly combine AI-generated voice/video clones and rogue autonomous agents to authorize fraudulent high-value Open Banking transfers.
* **The Build:** Stream OBP transactions into a real-time behavioral anomaly engine. When an API call exhibits non-human cadence or unusual counterparty patterns, the system dynamically revokes the OBP `View` token and enforces a step-up authentication challenge signed with a **post-quantum passkey (WebAuthn + ML-DSA)** inside an isolated enclave.

---

## Implementation Notes & Hackathon Shortcuts
* **Cryptographic Libraries:** Use **Open Quantum Safe (`liboqs` / `liboqs-python`)**, **Bouncy Castle** (Java/Kotlin—well suited for OBP's native Scala/JVM ecosystem), or **OpenSSL 3.2+** to generate real `ML-KEM-1024` and `ML-DSA-87` keys.
* **OBP Sandbox Features:** Leverage OBP's `Direct Login` for rapid prototyping, `Transaction Metadata / Comments` to anchor PQC signature hashes directly on the ledger without custom database migrations, and `Views` / `Entitlements` to enforce dynamic crypto-agility circuit breakers.
