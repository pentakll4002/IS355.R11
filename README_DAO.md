# HƯỚNG DẪN THỰC THI & DEMO ĐỒ ÁN DAO (IS355)

**Đề tài:** Xây dựng Mô hình Quản trị Phi tập trung (DAO) & Quỹ Sinh viên UIT  
**Môn học:** Công nghệ Blockchain - IS355.R11

---

## I. CẤU TRÚC THƯ MỤC DỰ ÁN

```text
IS355.R11/
├── contracts/                  # 1. SMART CONTRACTS (Tiêu chí 1 & 4)
│   ├── ClubMembershipNFT.sol   # Soulbound ERC-721: Thẻ thành viên khóa chuyển nhượng (gatekeeper cho propose)
│   ├── ClubGovToken.sol        # ERC-20 + ERC20Votes: Token quản trị có Snapshot chống vote lặp
│   └── ClubDAO.sol             # Core DAO: Quorum 20% theo snapshot, propose, vote, execute, Treasury
├── test/
│   └── ClubDAO.test.js         # Bộ 19 Unit Tests Hardhat kiểm tra nghiệp vụ & bảo mật
├── scripts/
│   ├── deploy.js               # Script deploy hệ thống, nạp 3 ETH Treasury & phân phối NFT/Token
│   └── simulate_dao.js         # Kịch bản mô phỏng vòng đời DAO hoàn chỉnh qua dòng lệnh
├── backend/                    # 2. BACKEND WEB3.PY & IPFS (Tiêu chí 2 & 3)
│   ├── requirements.txt        # web3, fastapi, uvicorn, pydantic, python-dotenv, requests
│   ├── app.py                  # API xác thực cử tri, truy xuất đề xuất, upload IPFS, auto-execute bot
│   └── ipfs_service.py         # Tích hợp Pinata IPFS, cache cục bộ & chống Path Traversal
├── frontend/                   # 3. GIAO DIỆN WEB3 DAPP (Tiêu chí 2)
│   ├── src/
│   │   ├── App.jsx             # Bảng đề xuất, Tạo đề xuất, Kho IPFS, Lý thuyết, Kết nối MetaMask
│   │   └── App.css             # Giao diện tối giản Cool Grey & Cobalt, không icon
│   └── package.json
├── ipfs_data/                  # 4. TÀI LIỆU QUẢN TRỊ IPFS (Tiêu chí 3)
│   ├── constitution.json       # Governance Rules (Hiến pháp DAO)
│   ├── proposal_equipments.md  # Proposal Documentation (Đề xuất mua sắm phòng Lab)
│   └── financial_report_q1.json# Financial Reports (Báo cáo dự toán chi phí)
└── hardhat.config.js           # Cấu hình Hardhat compiler (Solidity 0.8.24) & mạng lưới
```

---

## II. HƯỚNG DẪN CÀI ĐẶT MÔI TRƯỜNG (KHÔNG CẦN DOCKER)

Yêu cầu: **Node.js 20+** và **Python 3.11+**.

### 1. Cài đặt Smart Contract & Hardhat (thư mục gốc `IS355.R11`)
```bash
npm install
```

### 2. Cài đặt Frontend React Web3
```bash
cd frontend
npm install
cd ..
```

### 3. Tạo môi trường ảo Python & cài Backend Web3.py
```bash
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend/requirements.txt
```

*(Tùy chọn: sao chép `.env.example` thành `.env` và điền `PINATA_JWT` nếu muốn pin IPFS thật lên Pinata; bỏ trống sẽ tự dùng chế độ cache cục bộ.)*

---

## III. QUY TRÌNH CHẠY & KIỂM THỬ ĐỒ ÁN (DEMO WORKFLOW)

### Bước 1: Chạy 19 Unit Tests kiểm tra Smart Contract (Tiêu chí 1 & 4)
```bash
npx hardhat test
```
*Các nhóm kiểm thử tự động:*
- Ràng buộc **Soulbound NFT**: ví không có NFT bị chặn khi `propose()`; không thể mint trùng thẻ; không thể chuyển nhượng thẻ sang ví khác; hỗ trợ thu hồi thẻ (`revokeMemberCard`).
- Ràng buộc **Snapshot (`ERC20Votes`)**: tự động self-delegate khi nhận token; chặn gian lận chuyển token sang ví khác để bỏ phiếu lặp (*Transfer/Flash Voting*); cố định Quorum tại block tạo đề xuất (không bị pha loãng nếu mint thêm token sau đó).
- Ràng buộc **Thời gian & Double Voting**: chỉ bỏ phiếu trong hạn; 1 ví chỉ bỏ phiếu 1 lần; không `execute()` trước hạn hoặc quá 1 lần.
- Ràng buộc **Quorum & Tự động giải ngân**: từ chối đề xuất thiếu Quorum 20% hoặc bị bác bỏ (`For <= Against`); tự động chuyển ETH từ Treasury sang ví Vendor khi đủ điều kiện.

*(Có thể chạy thêm kịch bản mô phỏng nhanh bằng CLI: `npx hardhat run scripts/simulate_dao.js`.)*

---

### Bước 2: Khởi động Mạng Blockchain Local (Hardhat Node)
Mở **Terminal 1**:
```bash
npx hardhat node
```
*Node tạo 20 ví test có sẵn `10,000 ETH` và mở RPC tại `http://127.0.0.1:8545` (Chain ID `31337`).*

---

### Bước 3: Triển khai Contracts & Khởi động Backend Web3.py (Tiêu chí 2 & 3)
Mở **Terminal 2**:
```bash
npm run deploy:local
.\.venv\Scripts\activate
python backend/app.py
```
*Script `deploy:local` tự động:*
1. Triển khai `ClubMembershipNFT`, `ClubGovToken`, `ClubDAO` (`votingDuration = 300s`, `quorumPercentage = 20%`).
2. Nạp sẵn **3.0 ETH** vào Quỹ Treasury.
3. Mint Soulbound NFT `#1` cho ví Người đề xuất (Account #1).
4. Phân phối tổng cung **10,000 CGT** (Quorum 20% = `2,000 CGT`):
   - `1,000 CGT` cho Proposer (Account #1)
   - `3,000 CGT` cho Voter 1 (Account #2)
   - `1,500 CGT` cho Voter 2 (Account #3)
   - `4,500 CGT` dự trữ tại Deployer (Account #0)
5. Xuất địa chỉ contract và ABI sang `frontend/src/contracts/` và `backend/contracts/`.

*Backend chạy tại `http://localhost:8000` (Swagger UI tại `http://localhost:8000/docs`).*

---

### Bước 4: Khởi động Giao diện Web DApp (Tiêu chí 2)
Mở **Terminal 3**:
```bash
cd frontend
npm run dev
```
*Mở trình duyệt truy cập: `http://localhost:3000`.*

---

## IV. KỊCH BẢN DEMO BẰNG METAMASK (LIVE PRESENTATION)

1. **Cấu hình mạng Local trên MetaMask:**
   - RPC URL: `http://127.0.0.1:8545`
   - Chain ID: `31337`
   - Currency Symbol: `ETH`

2. **Import các ví test từ Terminal 1 vào MetaMask:**
   - **Account #1 (`0x7099...79C8` — Proposer):** Có Soulbound NFT `#1` + `1,000 CGT`.
   - **Account #2 (`0x3C44...93BC` — Voter 1):** Không có NFT + `3,000 CGT`.
   - **Account #3 (`0x90F7...b906` — Voter 2):** Không có NFT + `1,500 CGT`.
   - **Account #4 (`0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65` — Vendor):** Ví thụ hưởng nhận ETH giải ngân.

3. **Các bước trình diễn:**
   - **Bước 1 (Tạo đề xuất):** Kết nối Account #1 vào tab **Tạo đề xuất**, bấm **Điền ví Vendor mẫu** (`0x15d3...6A65`), nhập số tiền `0.5 ETH`, điền lý do rồi gửi. Hệ thống đẩy tài liệu lên IPFS lấy CID và ghi đề xuất kèm `snapshotBlock` lên Blockchain.
   - **Bước 2 (Biểu quyết Tán thành):** Chuyển sang Account #2 (`3,000 CGT`) → mở xem tài liệu IPFS trên **Bảng đề xuất** → bấm **Tán thành**. Tổng phiếu tăng lên `3,000 CGT` (vượt ngưỡng Quorum `2,000 CGT`), nút vote tự khóa với thông báo đã bỏ phiếu.
   - **Bước 3 (Biểu quyết Phản đối):** Chuyển sang Account #3 (`1,500 CGT`) → bấm **Phản đối**. Tiến độ cập nhật `3,000 CGT (66.7%)` vs `1,500 CGT (33.3%)`.
   - **Bước 4 (Giải ngân tự động):** Bấm **Tua nhanh 5 phút** để kết thúc hạn biểu quyết → trạng thái chuyển sang **Đạt điều kiện** → bấm **Thực thi giải ngân** (hoặc bấm **Chạy bot giải ngân** để Backend Web3.py tự gọi `execute()`). Smart Contract tự trừ `0.5 ETH` từ Treasury (`3.0 → 2.5 ETH`) và chuyển thẳng sang ví Vendor.

> **Lưu ý:** Mỗi khi tắt và mở lại `npx hardhat node`, hãy chạy lại `npm run deploy:local` và xóa dữ liệu nonce cũ trên MetaMask (*Settings → Advanced → Clear activity tab data*).
