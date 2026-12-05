// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title DeliverableRegistry
 * @notice Minimal on-chain audit registry that records SHA-256 hashes of
 *         approved project deliverables and emits a verifiable event.
 */
contract DeliverableRegistry {
    mapping(bytes32 => uint256) public recordedAt;

    event DeliverableRecorded(
        bytes32 indexed hash,
        address indexed recorder,
        uint256 timestamp
    );

    /**
     * @notice Record a SHA-256 bytes32 hash of an approved deliverable.
     * @param hash The 32-byte SHA-256 digest of the approved deliverable record.
     */
    function record(bytes32 hash) external {
        require(hash != bytes32(0), "Hash cannot be zero");
        recordedAt[hash] = block.timestamp;
        emit DeliverableRecorded(hash, msg.sender, block.timestamp);
    }
}
