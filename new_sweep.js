require('dotenv').config();
const { ethers } = require('ethers');

const {
  PRIVATE_KEY,
  CLAIM_CONTRACT,
  TOKEN_ADDRESS,
  SAFE_WALLET,
  RPC_URL
} = process.env;

// Constants
const MAX_RETRIES = 5;
const RETRY_DELAY = 1000;
const GAS_MULTIPLIER = 1.5;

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
const tokenContract = new ethers.Contract(TOKEN_ADDRESS, ERC20_ABI, wallet);

async function waitForTransaction(hash, maxAttempts = 20) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const receipt = await provider.getTransactionReceipt(hash);
      if (receipt) return receipt;
    } catch (err) {
      console.log(`Attempt ${i + 1}/${maxAttempts} to get receipt...`);
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error("Transaction confirmation timeout");
}

async function broadcastTx(rawTx, retries = MAX_RETRIES) {
  for (let i = 0; i < retries; i++) {
    try {
      return await provider.send("eth_sendRawTransaction", [rawTx]);
    } catch (err) {
      if (i === retries - 1) throw err;
      console.log(`⚠ Broadcast attempt ${i + 1}/${retries} failed: ${err.message}`);
      provider = getProvider();
      wallet = new ethers.Wallet(PRIVATE_KEY, provider);
      await new Promise(r => setTimeout(r, RETRY_DELAY));
    }
  }
}

async function getGasPrices() {
  const feeData = await provider.getFeeData();
  
  const maxFeePerGas = BigInt(Math.ceil(
    Number(feeData.maxFeePerGas ?? feeData.gasPrice) * GAS_MULTIPLIER
  ));
  
  const maxPriorityFeePerGas = BigInt(Math.ceil(
    Number(feeData.maxPriorityFeePerGas ?? (maxFeePerGas / 10n)) * GAS_MULTIPLIER
  ));

  return { maxFeePerGas, maxPriorityFeePerGas };
}

async function claimAndSweep() {
  try {
    // Check if already claimed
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

    // Get latest nonce and gas prices
    const nonce = await provider.getTransactionCount(COMPROMISED, "latest");
    const { maxFeePerGas, maxPriorityFeePerGas } = await getGasPrices();
    const chainId = (await provider.getNetwork()).chainId;

    // --- Claim transaction ---
    const claimTx = {
      to: CLAIM_CONTRACT,
      data: claimContract.interface.encodeFunctionData("claim", []),
      nonce,
      type: 2,
      maxFeePerGas,
      maxPriorityFeePerGas,
      gasLimit: 300000n,
      chainId
    };
    
    const signedClaim = await wallet.signTransaction(claimTx);
    const claimHash = await broadcastTx(signedClaim);
    console.log("🚀 Claim tx sent:", claimHash);

    // Wait for claim confirmation
    console.log("Waiting for claim confirmation...");
    const claimReceipt = await waitForTransaction(claimHash);
    
    if (!claimReceipt || claimReceipt.status !== 1) {
      console.log("❌ Claim failed");
      return false;
    }
    
    console.log("✅ Claim confirmed in block", claimReceipt.blockNumber);

    // Verify balance before sweep
    const balance = await tokenContract.balanceOf(COMPROMISED);
    if (balance === 0n) {
      console.log("❌ No tokens to sweep");
      return true;
    }
    console.log(`💰 Balance to sweep: ${ethers.formatUnits(balance, 18)} tokens`);

    // Get fresh data for sweep
    const sweepNonce = await provider.getTransactionCount(COMPROMISED, "latest");
    const sweepGas = await getGasPrices();

    // --- Sweep transaction ---
    const sweepTx = {
      to: TOKEN_ADDRESS,
      data: tokenContract.interface.encodeFunctionData("transfer", [SAFE_WALLET, balance]),
      nonce: sweepNonce,
      type: 2,
      maxFeePerGas: sweepGas.maxFeePerGas + ethers.parseUnits("1", "gwei"),
      maxPriorityFeePerGas: sweepGas.maxPriorityFeePerGas + ethers.parseUnits("1", "gwei"),
      gasLimit: 200000n,
      chainId: LINEA_CHAIN_ID
    };

    const signedSweep = await wallet.signTransaction(sweepTx);
    const sweepHash = await broadcastTx(signedSweep);
    console.log("🚨 Sweep tx sent:", sweepHash);

    console.log("Waiting for sweep confirmation...");
    const sweepReceipt = await waitForTransaction(sweepHash);
    
    if (sweepReceipt && sweepReceipt.status === 1) {
      const finalBalance = await tokenContract.balanceOf(SAFE_WALLET);
      console.log("✅ Sweep succeeded in block", sweepReceipt.blockNumber);
      console.log(`💎 Final safe wallet balance: ${ethers.formatUnits(finalBalance, 18)}`);
      return true;
    } else {
      console.log("❌ Sweep failed");
      return false;
    }
  } catch (err) {
    console.error("⚠ Error:", err.message);
    return false;
  }
}

async function runWithRetry() {
  console.log("🏃 Starting claim & sweep bot on Linea");
  console.log("📍 Compromised wallet:", COMPROMISED);
  console.log("🏦 Safe wallet:", SAFE_WALLET);

  while (true) {
    const success = await claimAndSweep();
    if (success) {
      console.log("🎉 Done. Exiting...");
      process.exit(0);
    }
    console.log("🔄 Retrying in 0.5s...");
    await new Promise(r => setTimeout(r, 500));
  }
}

runWithRetry();