<p align="center">
  <a href="https://www.uit.edu.vn/" title="Trường Đại học Công nghệ Thông tin" style="border: none;">
    <img src="https://i.imgur.com/WmMnSRt.png" alt="Trường Đại học Công nghệ Thông tin | University of Information Technology">
  </a>
</p>

<h1 align="center"><b>CÔNG NGHỆ BLOCKCHAIN - IS355</b></h1>

## GIỚI THIỆU MÔN HỌC

- **Tên môn học:** Công nghệ Blockchain
- **Mã môn học:** IS355
- **Mã lớp:** IS355.R11
- **Năm học:** HK1 (2026 - 2027)
- **Giảng viên:** ThS. Hà Lê Hoài Trung

## GIỚI THIỆU ĐỒ ÁN

- **Đề tài:** UIT Student Club DAO — Hệ thống Quản trị Ngân quỹ Phi tập trung
- **Mô tả:** Ứng dụng mô hình **Decentralized Autonomous Organization (DAO)** cho quỹ Câu lạc bộ Sinh viên UIT nhằm giải quyết bài toán *Principal-Agent Problem*. Toàn bộ ngân quỹ được giữ trực tiếp trên Smart Contract (Treasury), hồ sơ đề xuất lưu trữ phi tập trung trên IPFS, biểu quyết theo trọng số token có chốt sổ **Snapshot (`ERC20Votes`)** và tự động giải ngân (*Code is Law*) khi đạt Quorum mà không cần quản trị viên phê duyệt.

## CHỨC NĂNG CHÍNH

- **Định danh thành viên bằng Soulbound NFT (`ClubMembershipNFT`):** Thẻ thành viên ERC-721 khóa chuyển nhượng (chỉ mint hoặc thu hồi bởi quản trị); chỉ ví sở hữu NFT mới được tạo đề xuất chi quỹ (`propose()`).
- **Biểu quyết có trọng số theo Snapshot & Ủy quyền (`ClubGovToken` — `ERC20Votes`):** `1 CGT = 1 phiếu bầu`, tự động self-delegate khi nhận token, hỗ trợ ủy quyền phiếu (`delegate()`), chốt số dư và tổng cung tại `snapshotBlock` lúc tạo đề xuất để chống tấn công chuyển token vote lặp và chống pha loãng Quorum.
- **Tự động giải ngân & Nạp quỹ Treasury (`ClubDAO`):** Bất kỳ thành viên nào cũng có thể nạp ETH trực tiếp vào Treasury ngay trên giao diện (`receive()`); đề xuất hết hạn đạt Quorum tối thiểu 20% và `forVotes > againstVotes` sẽ tự chuyển ETH đến ví thụ hưởng qua `execute()` với bảo vệ `ReentrancyGuard`.
- **Lưu trữ tài liệu phi tập trung (IPFS):** Lưu Hiến pháp DAO, báo cáo dự toán tài chính và nội dung đề xuất off-chain qua Pinata IPFS hoặc cache cục bộ (có bảo vệ chống Path Traversal), chỉ lưu mã băm CID on-chain.
- **Backend Web3.py & Automation Bot:** Xác thực số dư và quyền biểu quyết on-chain, phục vụ API IPFS, tiện ích tua thời gian Hardhat EVM và bot quét tự động gọi `execute()`.
- **Giao diện Web3 DApp 6 tab (React + Ethers.js, tối giản không icon):**
  - **Bảng đề xuất:** Bộ lọc trạng thái (`Tất cả`, `Đang biểu quyết`, `Đạt điều kiện`, `Đã giải ngân`, `Không đạt`), đếm ngược theo thời gian khối, Quorum động, nút `Nạp quỹ ETH`, cảnh báo và chuyển mạng nhanh `Hardhat Local (31337)`.
  - **Tạo đề xuất:** Biểu mẫu validate đầu vào trực tiếp, tải hồ sơ lên IPFS và gửi giao dịch `propose()`.
  - **Thành viên:** Ủy quyền biểu quyết (`ERC20Votes Delegate`), xem danh sách hội viên Soulbound NFT và bảng quản trị cho ví Owner (cấp/thu hồi thẻ NFT, phát hành thêm CGT).
  - **Lịch sử:** Nhật ký minh bạch on-chain đọc 4 Event từ `ClubDAO` (`TreasuryDeposited`, `ProposalCreated`, `Voted`, `ProposalExecuted`) kèm bộ lọc, số Block, thời gian và TxHash.
  - **Tài liệu IPFS & Lý thuyết:** Tra cứu tài liệu quản trị off-chain và tổng quan học thuật về *Principal-Agent Problem*.

## CẤU TRÚC THƯ MỤC

```text
IS355.R11/
├── contracts/                  # Smart Contracts (Solidity 0.8.24 + OpenZeppelin v5)
│   ├── ClubMembershipNFT.sol   # Soulbound ERC-721: thẻ thành viên (quyền propose)
│   ├── ClubGovToken.sol        # ERC-20 + ERC20Votes: token quản trị theo snapshot & delegate
│   └── ClubDAO.sol             # Core DAO: Treasury, propose, vote, execute, Quorum 20%
├── test/
│   └── ClubDAO.test.js         # 19 Unit Tests kiểm thử nghiệp vụ & bảo mật
├── scripts/
│   ├── deploy.js               # Deploy contracts, nạp 3 ETH Treasury & cấp NFT/Token
│   └── simulate_dao.js         # Mô phỏng vòng đời DAO hoàn chỉnh qua CLI
├── backend/                    # FastAPI + Web3.py + IPFS Service
│   ├── app.py                  # REST API xác thực cử tri, IPFS, bot auto-execute
│   ├── ipfs_service.py         # Tích hợp Pinata IPFS + cache cục bộ an toàn
│   └── requirements.txt
├── frontend/                   # React 18 + Vite + Ethers.js v6 DApp
│   └── src/
│       ├── App.jsx             # 6 tab quản trị, nạp quỹ, lọc đề xuất, lịch sử on-chain, admin
│       └── App.css             # Giao diện tối giản Cool Grey & Cobalt, không icon
├── ipfs_data/                  # Tài liệu quản trị mẫu (Hiến pháp, Dự toán, Đề xuất)
├── start.bat                   # Script khởi chạy nhanh toàn bộ hệ thống bằng 1 lệnh (Windows)
├── hardhat.config.js           # Cấu hình Hardhat & mạng localhost / Sepolia
└── README_DAO.md               # Hướng dẫn cài đặt chi tiết & kịch bản demo đầy đủ
```

## CÔNG NGHỆ SỬ DỤNG

- **Smart Contracts:** [Solidity 0.8.24](https://soliditylang.org/), [OpenZeppelin Contracts v5](https://www.openzeppelin.com/contracts), [Hardhat](https://hardhat.org/)
- **Backend & Automation:** [FastAPI](https://fastapi.tiangolo.com/), [Python 3.11](https://www.python.org/), [Web3.py](https://web3py.readthedocs.io/)
- **Frontend DApp:** [React 18](https://react.dev/), [Vite](https://vitejs.dev/), [Ethers.js v6](https://docs.ethers.org/)
- **Lưu trữ phi tập trung:** [IPFS](https://ipfs.tech/) / [Pinata](https://www.pinata.cloud/)
- **Triển khai:** Script `start.bat` (Windows), Local CLI hoặc [Docker Compose](https://docs.docker.com/compose/)

## THÀNH VIÊN NHÓM

| STT | MSSV | Họ và Tên | GitHub | Email |
| :-- | :------- | :------------------- | :---------------------------------- | :---------------------- |
| 1 | 23520003 | Đặng Thiên Ân | https://github.com/pentakll4002 | 23520003@gm.uit.edu.vn |
| 2 | 23520022 | Nguyễn Văn Ân | https://github.com/Annv11022005 | 23520022@gm.uit.edu.vn |
| 3 | 23520131 | Phạm Công Đoàn | https://github.com/AdamNbz | 23520131@gm.uit.edu.vn |

## KHỞI CHẠY NHANH

Xem hướng dẫn chi tiết cài đặt, cấu hình MetaMask và kịch bản demo đầy đủ tại [README_DAO.md](./README_DAO.md).

```bash
# 1. Cài đặt thư viện (làm 1 lần đầu)
npm install
cd frontend && npm install && cd ..
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend/requirements.txt

# 2. Chạy kiểm thử Smart Contract (19 unit tests)
npx hardhat test

# 3. Khởi chạy toàn bộ hệ thống trên Windows bằng 1 lệnh (hoặc click đúp start.bat)
.\start.bat
```
