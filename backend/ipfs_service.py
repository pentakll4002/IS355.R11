import os
import re
import json
import hashlib
from pathlib import Path
import requests
from dotenv import load_dotenv

# Nạp biến môi trường từ file .env ở thư mục gốc dự án (nếu có)
PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(dotenv_path=PROJECT_ROOT / ".env")
load_dotenv()

# Cấu hình Pinata IPFS (nếu có JWT)
PINATA_JWT = os.getenv("PINATA_JWT", "").strip()
IPFS_GATEWAY = os.getenv("IPFS_GATEWAY", "https://gateway.pinata.cloud/ipfs/").strip()
if IPFS_GATEWAY and not IPFS_GATEWAY.endswith("/"):
    IPFS_GATEWAY += "/"

# Thư mục lưu trữ tài liệu IPFS cục bộ (fallback / cache)
DATA_DIR = PROJECT_ROOT / "ipfs_data"
CACHE_DIR = Path(__file__).resolve().parent / "ipfs_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Chỉ cho phép ký tự an toàn trong CID / tên alias (chặn Path Traversal)
CID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,128}$")

ALIAS_MAPPING = {
    "QmConstitutionJSON123456789UITDAO": "constitution.json",
    "QmFinancialReportQ12026UITBlockchain": "financial_report_q1.json",
    "QmProposalEquipmentsLab2026UIT": "proposal_equipments.md",
    "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco": "proposal_equipments.md",
}


class IPFSService:
    def __init__(self):
        self._seed_sample_files()

    @staticmethod
    def validate_cid(cid: str) -> str:
        """Kiểm tra tính hợp lệ của CID để ngăn chặn lỗ hổng Path Traversal."""
        cleaned = (cid or "").strip()
        if (
            not cleaned
            or ".." in cleaned
            or "/" in cleaned
            or "\\" in cleaned
            or not CID_PATTERN.match(cleaned)
        ):
            raise ValueError("Mã CID không hợp lệ")
        return cleaned

    @staticmethod
    def _safe_cache_path(key: str) -> Path:
        """Đảm bảo đường dẫn file cache luôn nằm trong CACHE_DIR."""
        safe_key = IPFSService.validate_cid(key)
        cache_root = CACHE_DIR.resolve()
        candidate = (cache_root / f"{safe_key}.json").resolve()
        if not candidate.is_relative_to(cache_root):
            raise ValueError("Đường dẫn lưu trữ không hợp lệ")
        return candidate

    def get_gateway_url(self, cid: str) -> str:
        safe_cid = self.validate_cid(cid)
        return f"{IPFS_GATEWAY}{safe_cid}"

    def _write_cache(self, cid: str, filename: str, content: str) -> None:
        cache_file = self._safe_cache_path(cid)
        cache_file.write_text(
            json.dumps(
                {"filename": filename, "content": content, "cid": cid},
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    def _seed_sample_files(self):
        """Khởi tạo trước các mã CID cho tài liệu mẫu trong ipfs_data và aliases."""
        if not DATA_DIR.exists():
            return

        for file_path in DATA_DIR.glob("*.*"):
            try:
                content = file_path.read_text(encoding="utf-8")
                cid = self._compute_cid(content)
                self._write_cache(cid, file_path.name, content)
                self._write_cache(file_path.name, file_path.name, content)
            except Exception as e:
                print(f"Lỗi khi seed file {file_path}: {e}")

        for alias_cid, target_filename in ALIAS_MAPPING.items():
            target_path = DATA_DIR / target_filename
            if target_path.exists():
                try:
                    content = target_path.read_text(encoding="utf-8")
                    self._write_cache(alias_cid, target_filename, content)
                except Exception as e:
                    print(f"Lỗi khi tạo alias {alias_cid}: {e}")

    def _compute_cid(self, content: str) -> str:
        """Tạo mã CID giả lập định dạng Qm... dựa trên SHA-256 cho chế độ local cache."""
        sha256 = hashlib.sha256(content.encode("utf-8")).hexdigest()
        return f"Qm{sha256[:44]}"

    def upload_json(self, data: dict, name: str = "metadata.json") -> str:
        """Đẩy dữ liệu JSON lên IPFS (Pinata nếu có JWT, luôn lưu kèm cache local)."""
        content_str = json.dumps(data, ensure_ascii=False, indent=2)

        if PINATA_JWT:
            try:
                url = "https://api.pinata.cloud/pinning/pinJSONToIPFS"
                headers = {
                    "Authorization": f"Bearer {PINATA_JWT}",
                    "Content-Type": "application/json",
                }
                body = {
                    "pinataContent": data,
                    "pinataMetadata": {"name": name},
                }
                resp = requests.post(url, headers=headers, json=body, timeout=10)
                if resp.status_code == 200:
                    real_cid = resp.json().get("IpfsHash")
                    if real_cid:
                        # Lưu kèm bản sao local để mở xem tức thời không chờ gateway đồng bộ
                        self._write_cache(real_cid, name, content_str)
                        return real_cid
            except Exception as e:
                print(f"[IPFS Pinata] Gặp lỗi khi upload, chuyển sang cache local: {e}")

        cid = self._compute_cid(content_str)
        self._write_cache(cid, name, content_str)
        return cid

    def upload_text(self, text: str, filename: str = "document.md") -> str:
        """Đẩy văn bản / Markdown lên IPFS (Pinata nếu có JWT, luôn lưu kèm cache local)."""
        if PINATA_JWT:
            try:
                url = "https://api.pinata.cloud/pinning/pinFileToIPFS"
                headers = {"Authorization": f"Bearer {PINATA_JWT}"}
                files = {"file": (filename, text.encode("utf-8"))}
                resp = requests.post(url, headers=headers, files=files, timeout=10)
                if resp.status_code == 200:
                    real_cid = resp.json().get("IpfsHash")
                    if real_cid:
                        self._write_cache(real_cid, filename, text)
                        return real_cid
            except Exception as e:
                print(f"[IPFS Pinata] Lỗi upload file: {e}")

        cid = self._compute_cid(text)
        self._write_cache(cid, filename, text)
        return cid

    def retrieve(self, cid: str) -> dict:
        """Lấy dữ liệu từ IPFS bằng CID (ưu tiên cache cục bộ, sau đó alias và gateway)."""
        safe_cid = self.validate_cid(cid)

        # 1. Kiểm tra cache local an toàn
        cache_file = self._safe_cache_path(safe_cid)
        if cache_file.exists():
            try:
                return json.loads(cache_file.read_text(encoding="utf-8"))
            except Exception:
                pass

        # 2. Kiểm tra alias mapping trong ipfs_data
        if safe_cid in ALIAS_MAPPING:
            target_path = DATA_DIR / ALIAS_MAPPING[safe_cid]
            if target_path.exists():
                return {
                    "filename": ALIAS_MAPPING[safe_cid],
                    "content": target_path.read_text(encoding="utf-8"),
                    "cid": safe_cid,
                }

        # 3. Thử tải từ các IPFS Gateway công khai đang hoạt động (đã bỏ cloudflare-ipfs.com)
        gateways = []
        for gw in [IPFS_GATEWAY, "https://ipfs.io/ipfs/", "https://dweb.link/ipfs/"]:
            if gw and gw not in gateways:
                gateways.append(gw)

        for gateway in gateways:
            try:
                resp = requests.get(f"{gateway}{safe_cid}", timeout=4)
                if resp.status_code == 200:
                    text_data = resp.text
                    self._write_cache(safe_cid, f"{safe_cid}.txt", text_data)
                    try:
                        parsed_json = json.loads(text_data)
                        return {"cid": safe_cid, "content": text_data, "parsed": parsed_json}
                    except Exception:
                        return {"cid": safe_cid, "content": text_data}
            except Exception:
                continue

        raise FileNotFoundError(f"Không tìm thấy tài liệu IPFS cho mã CID: {safe_cid}")
