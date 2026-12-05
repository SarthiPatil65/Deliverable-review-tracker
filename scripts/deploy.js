const fs = require('node:fs');
const path = require('node:path');
const hre = require('hardhat');

const DEPLOYMENT_FILE = path.join(__dirname, '..', 'web3-deployment.json');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log(`Deploying DeliverableRegistry with account: ${deployer.address}`);

  const Factory = await hre.ethers.getContractFactory('DeliverableRegistry');
  const contract = await Factory.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const artifact = await hre.artifacts.readArtifact('DeliverableRegistry');

  const deployment = {
    address,
    network: hre.network.name,
    rpcUrl: process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:8545',
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  fs.writeFileSync(DEPLOYMENT_FILE, JSON.stringify(deployment, null, 2));
  console.log(`DeliverableRegistry deployed to: ${address}`);
  console.log(`Saved deployment config to: ${DEPLOYMENT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
