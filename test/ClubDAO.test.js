const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Mô hình Quản trị Phi tập trung - ClubDAO Test Suite", function () {
  let ClubMembershipNFT, membershipNFT;
  let ClubGovToken, govToken;
  let ClubDAO, dao;
  let owner, memberProposer, voter1, voter2, nonMember, vendor;

  const VOTING_DURATION = 3600; // 1 gio (3600s)
  const QUORUM_PERCENT = 20;    // 20% quorum
  const TREASURY_DEPOSIT = ethers.parseEther("5.0"); // 5 ETH vao quy

  beforeEach(async function () {
    [owner, memberProposer, voter1, voter2, nonMember, vendor] = await ethers.getSigners();

    // 1. Deploy Membership NFT (ERC-721)
    ClubMembershipNFT = await ethers.getContractFactory("ClubMembershipNFT");
    membershipNFT = await ClubMembershipNFT.deploy("Club Member Card", "CMEMBER", "ipfs://base-uri/");
    await membershipNFT.waitForDeployment();

    // 2. Deploy Governance Token (ERC-20)
    ClubGovToken = await ethers.getContractFactory("ClubGovToken");
    govToken = await ClubGovToken.deploy("Club Gov Token", "CGT", 0);
    await govToken.waitForDeployment();

    // 3. Deploy ClubDAO Contract
    ClubDAO = await ethers.getContractFactory("ClubDAO");
    dao = await ClubDAO.deploy(
      await membershipNFT.getAddress(),
      await govToken.getAddress(),
      VOTING_DURATION,
      QUORUM_PERCENT
    );
    await dao.waitForDeployment();

    // 4. Nap 5 ETH vao Treasury cua DAO
    await owner.sendTransaction({
      to: await dao.getAddress(),
      value: TREASURY_DEPOSIT,
    });

    // 5. Cấp Membership NFT cho memberProposer (Tiêu chí 4: Minting)
    await membershipNFT.mintMemberCard(memberProposer.address, "Ban Ky Thuat");

    // 6. Cấp Governance Token cho các thành viên (Weighted voting)
    // Tong supply: 10,000 Token. Quorum 20% = 2,000 Token.
    await govToken.mint(memberProposer.address, ethers.parseEther("1000"), "Founder reward");
    await govToken.mint(voter1.address, ethers.parseEther("3000"), "Core contributor");
    await govToken.mint(voter2.address, ethers.parseEther("1000"), "Active member");
    await govToken.mint(owner.address, ethers.parseEther("5000"), "Reserve");
  });

  describe("Tiêu chí 4: Tokenomics & Phân quyền (ERC-20 Snapshot / Soulbound NFT)", function () {
    it("Ví có NFT mới được xác nhận là thành viên chính thức", async function () {
      expect(await membershipNFT.isMember(memberProposer.address)).to.equal(true);
      expect(await membershipNFT.isMember(nonMember.address)).to.equal(false);
    });

    it("Không thể mint trùng NFT cho ví đã có thẻ thành viên", async function () {
      await expect(
        membershipNFT.mintMemberCard(memberProposer.address, "Ban Chu Nhiem")
      ).to.be.revertedWith("Member already owns an NFT card");
    });

    it("Thẻ thành viên NFT là Soulbound - KHÔNG thể chuyển nhượng sang ví khác", async function () {
      await expect(
        membershipNFT.connect(memberProposer).transferFrom(memberProposer.address, nonMember.address, 1)
      ).to.be.revertedWith("NFT: Membership card is soulbound and non-transferable");
    });

    it("Admin có thể thu hồi (revoke) thẻ thành viên khi rời tổ chức", async function () {
      await expect(membershipNFT.revokeMemberCard(1))
        .to.emit(membershipNFT, "MembershipRevoked")
        .withArgs(memberProposer.address, 1);

      expect(await membershipNFT.isMember(memberProposer.address)).to.equal(false);
    });

    it("Số dư ERC-20 và quyền biểu quyết (auto-delegate) được phân bổ chính xác", async function () {
      expect(await govToken.balanceOf(voter1.address)).to.equal(ethers.parseEther("3000"));
      expect(await govToken.getVotes(voter1.address)).to.equal(ethers.parseEther("3000"));
      expect(await govToken.balanceOf(voter2.address)).to.equal(ethers.parseEther("1000"));
      expect(await govToken.getVotes(voter2.address)).to.equal(ethers.parseEther("1000"));
      expect(await govToken.totalSupply()).to.equal(ethers.parseEther("10000"));
    });
  });

  describe("Tiêu chí 1: Nghiệp vụ propose() & Ràng buộc", function () {
    const proposalAmount = ethers.parseEther("0.5");
    const ipfsCid = "QmTestIPFSHashProposalEquipments123456789";

    it("Thành viên KHÔNG có NFT thẻ thành viên sẽ BỊ CHẶN khi tạo đề xuất", async function () {
      await expect(
        dao.connect(nonMember).propose(vendor.address, proposalAmount, "Mua may in", ipfsCid)
      ).to.be.revertedWith("DAO: Must hold a Membership Card NFT to propose");
    });

    it("Thành viên CÓ NFT thẻ thành viên tạo đề xuất thành công và lưu Snapshot", async function () {
      await expect(
        dao.connect(memberProposer).propose(vendor.address, proposalAmount, "Mua may chieu", ipfsCid)
      ).to.emit(dao, "ProposalCreated");

      const prop = await dao.getProposal(1);
      expect(prop.title).to.equal("Mua may chieu");
      expect(prop.amount).to.equal(proposalAmount);
      expect(prop.ipfsCid).to.equal(ipfsCid);
      expect(prop.executed).to.equal(false);

      const snapshot = await dao.getProposalSnapshot(1);
      expect(snapshot.snapshotSupply).to.equal(ethers.parseEther("10000"));
      expect(snapshot.requiredQuorum).to.equal(ethers.parseEther("2000"));
    });

    it("Không thể đề xuất rút 0 ETH, tiêu đề rỗng, IPFS CID rỗng hoặc vượt quá Treasury", async function () {
      await expect(
        dao.connect(memberProposer).propose(vendor.address, 0, "Mua may chieu", ipfsCid)
      ).to.be.revertedWith("DAO: Amount must be greater than 0");

      await expect(
        dao.connect(memberProposer).propose(vendor.address, proposalAmount, "", ipfsCid)
      ).to.be.revertedWith("DAO: Title cannot be empty");

      await expect(
        dao.connect(memberProposer).propose(vendor.address, proposalAmount, "Mua may chieu", "")
      ).to.be.revertedWith("DAO: IPFS CID cannot be empty");

      const excessiveAmount = ethers.parseEther("100.0");
      await expect(
        dao.connect(memberProposer).propose(vendor.address, excessiveAmount, "Rut het quy", ipfsCid)
      ).to.be.revertedWith("DAO: Treasury does not have enough ETH");
    });
  });

  describe("Tiêu chí 1: Nghiệp vụ vote(), Snapshot & Chống gian lận", function () {
    const proposalAmount = ethers.parseEther("0.5");
    const ipfsCid = "QmTestIPFSHashProposalEquipments123456789";

    beforeEach(async function () {
      await dao.connect(memberProposer).propose(vendor.address, proposalAmount, "Mua may chieu", ipfsCid);
    });

    it("Tính toán chính xác sức nặng phiếu bầu dựa trên số dư ERC-20 tại Snapshot", async function () {
      // voter1 bo phieu Tan thanh (1) -> 3000 phieu
      await dao.connect(voter1).vote(1, 1);
      let prop = await dao.getProposal(1);
      expect(prop.forVotes).to.equal(ethers.parseEther("3000"));
      expect(prop.againstVotes).to.equal(0);

      // voter2 bo phieu Phan doi (0) -> 1000 phieu
      await dao.connect(voter2).vote(1, 0);
      prop = await dao.getProposal(1);
      expect(prop.forVotes).to.equal(ethers.parseEther("3000"));
      expect(prop.againstVotes).to.equal(ethers.parseEther("1000"));
    });

    it("Ngăn chặn gian lận bỏ phiếu 2 lần (Double Voting)", async function () {
      await dao.connect(voter1).vote(1, 1);
      await expect(dao.connect(voter1).vote(1, 1)).to.be.revertedWith(
        "DAO: You have already voted on this proposal"
      );
    });

    it("Ngăn chặn tấn công chuyển Token sang ví khác để bỏ phiếu lặp (Transfer/Flash Voting)", async function () {
      // voter1 vote xong voi 3,000 CGT
      await dao.connect(voter1).vote(1, 1);

      // voter1 chuyen toan bo 3,000 CGT sang vi nonMember de co gang vote lan 2
      await govToken.connect(voter1).transfer(nonMember.address, ethers.parseEther("3000"));
      expect(await govToken.balanceOf(nonMember.address)).to.equal(ethers.parseEther("3000"));

      // nonMember KHONG the vote tren de xuat #1 vi tai snapshotBlock so du la 0
      await expect(dao.connect(nonMember).vote(1, 1)).to.be.revertedWith(
        "DAO: Must hold governance tokens to vote"
      );

      // Nhung voi de xuat #2 tao SAU khi nhan token, nonMember co the vote hop le
      await dao.connect(memberProposer).propose(vendor.address, proposalAmount, "De xuat moi", ipfsCid);
      await dao.connect(nonMember).vote(2, 1);
      const prop2 = await dao.getProposal(2);
      expect(prop2.forVotes).to.equal(ethers.parseEther("3000"));
    });

    it("Ví không có token quản trị không được phép bỏ phiếu", async function () {
      await expect(dao.connect(nonMember).vote(1, 1)).to.be.revertedWith(
        "DAO: Must hold governance tokens to vote"
      );
    });

    it("Không thể bỏ phiếu sau khi hết hạn hoặc truyền giá trị support không hợp lệ", async function () {
      await expect(dao.connect(voter1).vote(1, 2)).to.be.revertedWith("DAO: Invalid vote type");

      await time.increase(VOTING_DURATION + 1);
      await expect(dao.connect(voter1).vote(1, 1)).to.be.revertedWith(
        "DAO: Voting period has ended"
      );
    });
  });

  describe("Tiêu chí 1: Nghiệp vụ execute() & Ràng buộc Quorum / Thời gian", function () {
    const proposalAmount = ethers.parseEther("1.0");
    const ipfsCid = "QmTestIPFSHashProposalEquipments123456789";

    beforeEach(async function () {
      await dao.connect(memberProposer).propose(vendor.address, proposalAmount, "Mua Laptop AI Lab", ipfsCid);
    });

    it("Không thể execute() khi thời gian biểu quyết chưa kết thúc", async function () {
      await dao.connect(voter1).vote(1, 1);
      await expect(dao.execute(1)).to.be.revertedWith("DAO: Voting period is still active");
    });

    it("Không thể execute() nếu KHÔNG đạt tỷ lệ tối thiểu Quorum", async function () {
      // Tong supply: 10,000. Quorum 20% = 2,000 Token.
      // Chỉ voter2 vote (1,000 Token) < 2,000 Quorum
      await dao.connect(voter2).vote(1, 1);

      // Tua nhanh thoi gian qua thoi han bieu quyet
      await time.increase(VOTING_DURATION + 1);

      await expect(dao.execute(1)).to.be.revertedWith("DAO: Quorum not reached");
    });

    it("Không thể execute() nếu đề xuất bị bác bỏ (For <= Against)", async function () {
      // voter1 phan doi (3,000) > voter2 tan thanh (1,000)
      await dao.connect(voter1).vote(1, 0);
      await dao.connect(voter2).vote(1, 1);

      await time.increase(VOTING_DURATION + 1);

      expect(await dao.state(1)).to.equal(2); // Defeated
      await expect(dao.execute(1)).to.be.revertedWith("DAO: Proposal was defeated (For <= Against)");
    });

    it("Ngưỡng Quorum cố định theo Snapshot - không bị pha loãng nếu mint thêm token sau khi tạo đề xuất", async function () {
      await dao.connect(voter1).vote(1, 1); // 3,000 >= 2,000 Quorum tai snapshot

      // Admin mint them 100,000 token SAU khi de xuat da tao
      await govToken.mint(owner.address, ethers.parseEther("100000"), "Post-proposal mint");

      await time.increase(VOTING_DURATION + 1);

      // Van execute thanh cong vi snapshotSupply = 10,000 (Quorum = 2,000)
      await expect(dao.execute(1))
        .to.emit(dao, "ProposalExecuted")
        .withArgs(1, vendor.address, proposalAmount);
    });

    it("Tự động giải ngân ETH cho người nhận khi đạt đủ Quorum và Tán thành > Phản đối", async function () {
      // voter1 vote Tan thanh: 3,000 Token (đã đạt Quorum 2,000 và > Against)
      await dao.connect(voter1).vote(1, 1);
      // voter2 vote Phan doi: 1,000 Token
      await dao.connect(voter2).vote(1, 0);

      // Tua nhanh thoi gian qua han bieu quyet
      await time.increase(VOTING_DURATION + 1);

      const vendorInitialBalance = await ethers.provider.getBalance(vendor.address);

      // Bat ky ai cung co the goi execute() de trigger he thong ("Code is Law")
      await expect(dao.connect(nonMember).execute(1))
        .to.emit(dao, "ProposalExecuted")
        .withArgs(1, vendor.address, proposalAmount);

      // Kiem tra so du cua vendor tang dung 1 ETH
      const vendorFinalBalance = await ethers.provider.getBalance(vendor.address);
      expect(vendorFinalBalance - vendorInitialBalance).to.equal(proposalAmount);

      // Kiem tra trang thai da doi sang Executed
      const prop = await dao.getProposal(1);
      expect(prop.executed).to.equal(true);
    });

    it("Không thể execute() 2 lần trên cùng một đề xuất", async function () {
      await dao.connect(voter1).vote(1, 1);
      await time.increase(VOTING_DURATION + 1);
      await dao.execute(1);

      await expect(dao.execute(1)).to.be.revertedWith("DAO: Proposal has already been executed");
    });
  });
});
