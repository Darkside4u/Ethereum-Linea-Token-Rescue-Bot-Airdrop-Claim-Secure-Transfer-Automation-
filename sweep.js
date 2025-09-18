require('dotenv').config();
const { ethers } = require('ethers');

const {
  PRIVATE_KEY,
  CLAIM_CONTRACT,
  TOKEN_ADDRESS,
  SAFE_WALLET,
  RPC_URL
} = process.env;

// --- Multiple RPCs for rotation ---
const RPCS = [
  RPC_URL,
].filter(Boolean);

let providerIndex = 0;
function getProvider() {
  const url = RPCS[providerIndex];
  console.log(`🔄 Using provider: ${url}`);
  providerIndex = (providerIndex + 1) % RPCS.length;
  return new ethers.JsonRpcProvider(url);
}

let provider = getProvider();
let wallet = new ethers.Wallet(PRIVATE_KEY, provider);
const COMPROMISED = wallet.address;

// --- ABIs ---
const CLAIM_ABI = [
  "function claim() external",
  "function hasClaimed(address user) view returns (bool)",
  "function calculateAllocation(address user) view returns (uint256)"
];
const ERC20_ABI = [
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)"
];

const claimContract = new ethers.Contract(CLAIM_CONTRACT, CLAIM_ABI, wallet);
const tokenIface = new ethers.Interface(ERC20_ABI);

async function broadcastTx(rawTx) {
  try {
    return await provider.send("eth_sendRawTransaction", [rawTx]);
  } catch (err) {
    console.log(`⚠ Broadcast error: ${err.message} — rotating provider...`);
    provider = getProvider();
    wallet = new ethers.Wallet(PRIVATE_KEY, provider);
    throw err;
  }
}

async function claimAndSweep() {
  try {
    const already = await claimContract.hasClaimed(COMPROMISED);
    if (already) {
      console.log("⚠ Already claimed!");
      return true;
    }

    const allocation = await claimContract.calculateAllocation(COMPROMISED);
    if (allocation === 0n) {
      console.log("❌ Allocation is 0");
      return true;
    }
    console.log(`📦 Allocation: ${ethers.formatUnits(allocation, 18)} tokens`);

    const nonce = await provider.getTransactionCount(COMPROMISED, "pending");
    const feeData = await provider.getFeeData();

    const maxFeePerGas = ((feeData.maxFeePerGas ?? feeData.gasPrice) * 12n) / 10n;
    const maxPriorityFeePerGas = ((feeData.maxPriorityFeePerGas ?? (maxFeePerGas / 10n)) * 12n) / 10n;

    const chainId = (await provider.getNetwork()).chainId;

    // --- Claim transaction ---
    const claimTx = {
      to: CLAIM_CONTRACT,
      data: claimContract.interface.encodeFunctionData("claim", []),
      nonce,
      type: 2,
      maxFeePerGas,
      maxPriorityFeePerGas,
      gasLimit: 110000n,
      chainId
    };
    const signedClaim = await wallet.signTransaction(claimTx);

    const claimHash = await broadcastTx(signedClaim);
    console.log("🚀 Claim tx sent:", claimHash);

    // Wait until claim is confirmed
    const claimReceipt = await provider.waitForTransaction(claimHash, 1, 10_000);
    if (!claimReceipt || claimReceipt.status !== 1) {
      console.log("❌ Claim failed, retrying...");
      return false;
    }
    console.log("✅ Claim confirmed in block", claimReceipt.blockNumber);

    // --- Sweep transaction ---
    const sweepTx = {
      to: TOKEN_ADDRESS,
      data: tokenIface.encodeFunctionData("transfer", [SAFE_WALLET, allocation]),
      nonce: nonce + 1, // next nonce
      type: 2,
      maxFeePerGas,
      maxPriorityFeePerGas,
      gasLimit: 150000n,
      chainId
    };
    const signedSweep = await wallet.signTransaction(sweepTx);

    const sweepHash = await broadcastTx(signedSweep);
    console.log("🚨 Sweep tx sent:", sweepHash);

    const sweepReceipt = await provider.waitForTransaction(sweepHash, 1, 10_000);
    if (sweepReceipt && sweepReceipt.status === 1) {
      console.log("✅ Claim+Sweep succeeded in block", sweepReceipt.blockNumber);
      return true;
    } else {
      console.log("❌ Sweep failed");
      return false;
    }
  } catch (err) {
    console.error("⚠ Error in claimAndSweep:", err.message);
    return false;
  }
}

async function runWithRetry() {
  while (true) {
    const success = await claimAndSweep();
    if (success) {
      console.log("🎉 Done. Exiting...");
      process.exit(0);
    }
    await new Promise(r => setTimeout(r, 500)); // retry every 0.5s
  }
}

runWithRetry();
