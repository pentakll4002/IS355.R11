// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title ClubGovToken
 * @dev Tiêu chí 4: Governance Token (ERC-20 + ERC20Votes Snapshot).
 * - Người nắm giữ token có quyền tham gia bỏ phiếu DAO theo trọng số (1 token = 1 phiếu).
 * - Tích hợp cơ chế Snapshot (ERC20Votes) theo block để chống tấn công chuyển token sang ví khác
 *   nhằm bỏ phiếu nhiều lần trên cùng một đề xuất (Flash/Transfer Voting).
 * - Tự động self-delegate khi nhận token lần đầu để trải nghiệm người dùng liền mạch.
 */
contract ClubGovToken is ERC20, ERC20Votes, Ownable {
    event TokensMinted(address indexed to, uint256 amount, string reason);

    constructor(
        string memory name,
        string memory symbol,
        uint256 initialSupply
    ) ERC20(name, symbol) EIP712(name, "1") Ownable(msg.sender) {
        if (initialSupply > 0) {
            _mint(msg.sender, initialSupply);
        }
    }

    /**
     * @dev Cấp token cho thành viên khi đóng góp công sức/tài chính vào tổ chức
     */
    function mint(address to, uint256 amount, string memory reason) external onlyOwner {
        require(to != address(0), "Token: Invalid recipient address");
        require(amount > 0, "Token: Mint amount must be greater than 0");
        _mint(to, amount);
        emit TokensMinted(to, amount, reason);
    }

    /**
     * @dev Ghi đè _update để cập nhật checkpoint phiếu bầu và tự động self-delegate
     * khi ví nhận token lần đầu (chưa thiết lập delegatee).
     */
    function _update(address from, address to, uint256 value)
        internal
        override(ERC20, ERC20Votes)
    {
        if (to != address(0) && delegates(to) == address(0)) {
            _delegate(to, to);
        }
        super._update(from, to, value);
    }
}
