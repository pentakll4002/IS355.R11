# HƯỚNG DẪN THỰC THI & DEMO ĐỒ ÁN DAO (IS355)

**Đề tài:** Xây dựng Mô hình Quản trị Phi tập trung (DAO) & Quỹ Sinh viên UIT  
**Môn học:** Công nghệ Blockchain - IS355.R11

---

## I. CẤU TRÚC THƯ MỤC DỰ ÁN

```text
IS355.R11/
├── contracts/                  # 1. SMART CONTRACTS (Tiêu chí 1 & 4)
│   ├── ClubMembershipNFT.sol   # Soulbound ERC-721: Thẻ thành viên khóa chuyển nhượng (gatekeeper cho propose)
│   ├── ClubGovToken.sol        # ERC-20 + ERC20Votes: Token quản trị có Snapshot & Delegate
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
│   │   ├── App.jsx             # 6 tab: Bảng đề xuất, Tạo đề xuất, Thành viên, Lịch sử, IPFS, Lý thuyết
│   │   └── App.css             # Giao diện tối giản Cool Grey & Cobalt, không icon
│   └── package.json
├── ipfs_data/                  # 4. TÀI LIỆU QUẢN TRỊ IPFS (Tiêu chí 3)
│   ├── constitution.json       # Governance Rules (Hiến pháp DAO)
│   ├── proposal_equipments.md  # Proposal Documentation (Đề xuất mua sắm phòng Lab)
│   └── financial_report_q1.json# Financial Reports (Báo cáo dự toán chi phí)
├── start.bat                   # Script khởi chạy nhanh 1 lệnh cho Windows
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

### Cách nhanh nhất trên Windows (1 lệnh duy nhất)
Sau khi cài đặt xong mục II, chỉ cần click đúp vào **`start.bat`** hoặc chạy tại thư mục gốc:
```bash
.\start.bat
```
Script sẽ tự động:
1. Mở **Hardhat Node** (cổng `8545`) và chờ RPC sẵn sàng.
2. Chạy **`npm run deploy:local`** để triển khai 3 hợp đồng, nạp `3.0 ETH` vào Treasury, cấp NFT `#1` và phân phối `10,000 CGT`.
3. Mở **Backend FastAPI** (`http://localhost:8000/docs`).
4. Mở **Frontend React DApp** (`http://localhost:3000`).

---

### Chạy thủ công từng bước (hoặc chạy Unit Tests)

#### Bước 1: Chạy 19 Unit Tests kiểm tra Smart Contract (Tiêu chí 1 & 4)
```bash
npx hardhat test
```
*Các nhóm kiểm thử tự động:*
- Ràng buộc **Soulbound NFT**: ví không có NFT bị chặn khi `propose()`; không thể mint trùng thẻ; không thể chuyển nhượng thẻ sang ví khác; hỗ trợ thu hồi thẻ (`revokeMemberCard`).
- Ràng buộc **Snapshot (`ERC20Votes`)**: tự động self-delegate khi nhận token; chặn gian lận chuyển token sang ví khác để bỏ phiếu lặp (*Transfer/Flash Voting*); cố định Quorum tại block tạo đề xuất (không bị pha loãng nếu mint thêm token sau đó).
- Ràng buộc **Thời gian & Double Voting**: chỉ bỏ phiếu trong hạn; 1 ví chỉ bỏ phiếu 1 lần; không `execute()` trước hạn hoặc quá 1 lần.
- Ràng buộc **Quorum & Tự động giải ngân**: từ chối đề xuất thiếu Quorum 20% hoặc bị bác bỏ (`For <= Against`); tự động chuyển ETH từ Treasury sang ví Vendor khi đủ điều kiện.

*(Có thể chạy thêm kịch bản mô phỏng nhanh bằng CLI: `npx hardhat run scripts/simulate_dao.js`.)*

#### Bước 2–4: Chạy 3 cửa sổ Terminal riêng lẻ (nếu không dùng `start.bat`)
- **Terminal 1 (Hardhat Node — cổng `8545`):**
  ```bash
  npx hardhat node
  ```
- **Terminal 2 (Deploy + Backend FastAPI — cổng `8000`):**
  ```bash
  npm run deploy:local
  .\.venv\Scripts\activate
  python backend/app.py
  ```
- **Terminal 3 (Frontend DApp — cổng `3000`):**
  ```bash
  cd frontend
  npm run dev
  ```

*Phân bổ khởi tạo sau khi chạy `npm run deploy:local` (Quorum 20% = `2,000 CGT` / `10,000 CGT`):*
- `Deployer (Account #0)`: `4,500 CGT` + quyền `Owner` (cấp/thu hồi NFT, phát hành CGT)
- `Proposer (Account #1)`: **Soulbound NFT `#1`** + `1,000 CGT`
- `Voter 1 (Account #2)`: `3,000 CGT`
- `Voter 2 (Account #3)`: `1,500 CGT`
- `Vendor (Account #4)`: ví thụ hưởng nhận ETH giải ngân (`0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65`)

---

## IV. KỊCH BẢN DEMO BẰNG METAMASK (LIVE PRESENTATION)

1. **Cấu hình mạng Local trên MetaMask:**
   - RPC URL: `http://127.0.0.1:8545` · Chain ID: `31337` · Currency Symbol: `ETH`
   - Truy cập web bằng **`http://localhost:3000`**.

2. **Import các ví test từ cửa sổ Hardhat Node vào MetaMask:**
   - **Account #0 (`0xf39F...2266` — Admin/Owner):** Dùng để test cấp/thu hồi NFT & phát hành CGT.
   - **Account #1 (`0x7099...79C8` — Proposer):** Có Soulbound NFT `#1` + `1,000 CGT`.
   - **Account #2 (`0x3C44...93BC` — Voter 1):** Không có NFT + `3,000 CGT`.
   - **Account #3 (`0x90F7...b906` — Voter 2):** Không có NFT + `1,500 CGT`.

3. **Các bước trình diễn đầy đủ tính năng:**
   - **Bước 1 (Tạo đề xuất):** Dùng Account #1 vào tab **Tạo đề xuất**, bấm **Điền ví Vendor mẫu**, nhập `0.5 ETH` và kế hoạch → gửi đề xuất (tự đẩy IPFS lấy CID và chốt `snapshotBlock`).
   - **Bước 2 (Biểu quyết & Bộ lọc):** Chuyển Account #2 (`3,000 CGT`) mở **Xem hồ sơ IPFS** → bấm **Tán thành** (đạt Quorum `2,000 CGT`, nút vote tự khóa). Chuyển Account #3 (`1,500 CGT`) → bấm **Phản đối**. Thử lọc trạng thái trên thanh bộ lọc.
   - **Bước 3 (Giải ngân tự động):** Bấm **Tua nhanh 5 phút** → trạng thái đổi sang **Đạt điều kiện** → bấm **Thực thi giải ngân** (hoặc **Chạy bot giải ngân** bằng Web3.py). Treasury tự giảm `3.0 → 2.5 ETH` và chuyển `0.5 ETH` thẳng sang ví Vendor.
   - **Bước 4 (Nạp quỹ Treasury):** Bấm **Nạp quỹ ETH** trong ô **Ngân quỹ Treasury**, chọn `1 ETH` → xác nhận MetaMask để đóng góp thêm ETH trực tiếp vào hợp đồng `ClubDAO`.
   - **Bước 5 (Thành viên, Ủy quyền & Quản trị):** Vào tab **Thành viên** để thử ủy quyền phiếu `CGT` (`ERC20Votes Delegate`), xem danh sách Soulbound NFT; chuyển sang Account #0 (`Owner`) để thử cấp/thu hồi thẻ NFT và phát hành thêm `CGT`.
   - **Bước 6 (Nhật ký minh bạch on-chain):** Mở tab **Lịch sử** để kiểm tra toàn bộ sự kiện nạp quỹ, tạo đề xuất, bỏ phiếu và giải ngân kèm số Block và `TxHash`.

> **Lưu ý:** Mỗi khi tắt và mở lại `npx hardhat node` (hoặc chạy lại `start.bat`), hãy vào **MetaMask → Settings → Advanced → Clear activity tab data** để xóa cache nonce cũ.
