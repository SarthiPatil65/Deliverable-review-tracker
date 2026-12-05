const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');

const DEFAULT_DEPLOYMENT_FILE = path.join(__dirname, 'web3-deployment.json');

const REGISTRY_ABI = [
  'function record(bytes32 hash) external',
  'function recordedAt(bytes32 hash) external view returns (uint256)',
  'event DeliverableRecorded(bytes32 indexed hash, address indexed recorder, uint256 timestamp)',
];

/**
 * Generate a deterministic SHA-256 bytes32 hex digest (0x + 64 hex chars)
 * representing an approved deliverable's core details.
 *
 * @param {object} submission
 * @returns {string}
 */
function hashApprovedSubmission(submission) {
  const canonicalPayload = JSON.stringify({
    id: submission.id,
    title: submission.title,
    repo_url: submission.repo_url,
    summary: submission.summary,
    status: submission.status,
    feedback: submission.feedback ?? null,
    reviewed_at: submission.reviewed_at ?? null,
  });

  const digestHex = crypto.createHash('sha256').update(canonicalPayload).digest('hex');
  return `0x${digestHex}`;
}

/**
 * Read local Hardhat deployment metadata if present.
 *
 * @param {string} deploymentFile
 * @returns {{ address?: string, rpcUrl?: string } | null}
 */
function readDeploymentConfig(deploymentFile = DEFAULT_DEPLOYMENT_FILE) {
  try {
    if (!fs.existsSync(deploymentFile)) {
      return null;
    }
    const raw = fs.readFileSync(deploymentFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Create a fault-tolerant blockchain recorder for approved submissions.
 * Never throws: returns a 0x transaction hash on success, or null if the
 * local Hardhat node or contract deployment is unavailable.
 *
 * @param {object} [options]
 */
function createBlockchainRecorder(options = {}) {
  const deploymentFile = options.deploymentFile || DEFAULT_DEPLOYMENT_FILE;
  const timeoutMs = Number(options.timeoutMs) || 3000;

  return {
    hashApprovedSubmission,

    async recordApproval(submission) {
      const deployment = readDeploymentConfig(deploymentFile);
      const contractAddress =
        options.contractAddress ||
        process.env.BLOCKCHAIN_CONTRACT_ADDRESS ||
        (deployment && deployment.address) ||
        null;

      if (!contractAddress || !ethers.isAddress(contractAddress)) {
        return null;
      }

      const rpcUrl =
        options.rpcUrl ||
        process.env.BLOCKCHAIN_RPC_URL ||
        (deployment && deployment.rpcUrl) ||
        'http://127.0.0.1:8545';

      const privateKey = options.privateKey || process.env.BLOCKCHAIN_PRIVATE_KEY || null;

      let provider;
      try {
        const request = new ethers.FetchRequest(rpcUrl);
        request.timeout = timeoutMs;
        provider = new ethers.JsonRpcProvider(request);

        const signer = privateKey
          ? new ethers.Wallet(privateKey, provider)
          : await provider.getSigner(0);

        const contract = new ethers.Contract(contractAddress, REGISTRY_ABI, signer);
        const submissionHash = hashApprovedSubmission(submission);

        const tx = await contract.record(submissionHash);
        const receipt = await tx.wait();
        return (receipt && receipt.hash) || tx.hash || null;
      } catch (err) {
        console.warn(
          '[Web3] Blockchain unavailable or recording failed; saving approval with tx_hash = NULL:',
          err && err.shortMessage ? err.shortMessage : err && err.message ? err.message : err
        );
        return null;
      } finally {
        if (provider && typeof provider.destroy === 'function') {
          provider.destroy();
        }
      }
    },
  };
}

module.exports = {
  REGISTRY_ABI,
  DEFAULT_DEPLOYMENT_FILE,
  hashApprovedSubmission,
  readDeploymentConfig,
  createBlockchainRecorder,
};
