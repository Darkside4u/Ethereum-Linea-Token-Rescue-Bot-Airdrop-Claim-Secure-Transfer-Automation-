🔑 Project Title

Ethereum/Linea Token Rescue Bot (Airdrop Claim + Secure Transfer Automation)

📌 Tech Stack

Languages:

JavaScript (Node.js, Ethers.js) → for scripting, automation, and interaction with smart contracts.

Solidity (Smart Contract ABI handling) → understanding of contract methods (claim(), transfer(), etc.) and encoding transactions.

Blockchain Tools & Protocols:

Ethers.js v6 → low-level blockchain interaction, raw transaction building, gas management.

Ethereum/Linea RPC (Alchemy, Infura, Public RPCs) → multiple providers for redundancy and fault tolerance.

ERC20 Standards → token balance and transfer handling.

DevOps & Infra:

dotenv → secure environment variable management (private keys, RPC URLs).

Retry Logic & Provider Rotation → resilient execution under network congestion.

Transaction Monitoring → manual receipt polling with timeouts for reliability.

🛠️ Problem Statement

Rescue tokens from a compromised wallet during an airdrop claim event.

The wallet was exposed, so tokens needed to be claimed and instantly swept to a secure wallet before attackers could drain them.

Network congestion and RPC failures were a challenge, requiring optimized transaction construction and retry logic.

🚀 Achievements

Built a one-click automated bot that:

Claims tokens from the official airdrop smart contract.

Immediately transfers them to a secure cold wallet.

Boosts gas fees dynamically to front-run attackers.

Retries failed broadcasts across multiple RPCs.

Monitors and confirms both claim & transfer transactions on-chain.

Reduced manual risk → no need to manually sign/claim via UI (which could expose tokens longer).

Prevented loss of ~3814 tokens by rescuing them seconds after claim.

Demonstrated expertise in blockchain automation, gas management, and low-level transaction engineering.

📊 Key Features You Can Highlight

Custom Transaction Builder: Constructed raw EIP-1559 transactions with precise nonce & gas fee control.

Gas Optimization & Speed: Implemented GAS_MULTIPLIER and gwei bumping to guarantee priority inclusion.

Resilient Architecture: Built retry logic with provider rotation to survive RPC overloads.

Secure Workflow: Integrated .env for sensitive keys and safe wallet addresses.

Real-World Impact: Successfully executed under live conditions (congested network, pending queue >1000).
