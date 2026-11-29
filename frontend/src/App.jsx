import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ethers } from 'ethers';
import contractsConfig from './contracts/config.json';
import ClubDAOAbi from './contracts/ClubDAO.json';
import ClubGovTokenAbi from './contracts/ClubGovToken.json';
import ClubMembershipNFTAbi from './contracts/ClubMembershipNFT.json';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';
const EXPECTED_CHAIN_ID = Number(contractsConfig.chainId || 31337);
const EXPECTED_CHAIN_HEX = '0x' + EXPECTED_CHAIN_ID.toString(16);

const STATE_META = {
  0: { label: 'Chờ mở', slug: 'pending' },
  1: { label: 'Đang biểu quyết', slug: 'active' },
  2: { label: 'Không đạt', slug: 'defeated' },
  3: { label: 'Đạt điều kiện', slug: 'succeeded' },
  4: { label: 'Đã giải ngân', slug: 'executed' },
};

const NAV_ITEMS = [
  { id: 'board', label: 'Bảng đề xuất' },
  { id: 'propose', label: 'Tạo đề xuất' },
  { id: 'members', label: 'Thành viên' },
  { id: 'history', label: 'Lịch sử' },
  { id: 'ipfs', label: 'Tài liệu IPFS' },
  { id: 'paper', label: 'Lý thuyết' },
];

const PROPOSAL_FILTERS = [
  { id: 'all', label: 'Tất cả' },
  { id: '1', label: 'Đang biểu quyết' },
  { id: '3', label: 'Đạt điều kiện' },
  { id: '4', label: 'Đã giải ngân' },
  { id: '2', label: 'Không đạt' },
];

const ACTIVITY_FILTERS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'deposit', label: 'Nạp quỹ' },
  { id: 'propose', label: 'Tạo đề xuất' },
  { id: 'vote', label: 'Biểu quyết' },
  { id: 'execute', label: 'Giải ngân' },
];

const IPFS_LIBRARY = [
  {
    category: 'Quy chế quản trị',
    title: 'Hiến pháp DAO (constitution.json)',
    description:
      'Quy định về điều kiện thành viên NFT, tỷ lệ Quorum tối thiểu 20%, cơ chế biểu quyết theo snapshot và quy trình tự động giải ngân.',
    cid: 'QmConstitutionJSON123456789UITDAO',
  },
  {
    category: 'Báo cáo tài chính',
    title: 'Dự toán mua sắm Q1 (financial_report_q1.json)',
    description:
      'Bảng dự toán chi tiết từng hạng mục thiết bị phần cứng, báo giá tham chiếu từ nhà cung cấp và xác nhận của ban kiểm soát.',
    cid: 'QmFinancialReportQ12026UITBlockchain',
  },
  {
    category: 'Hồ sơ đề xuất mẫu',
    title: 'Kế hoạch trang bị Lab (proposal_equipments.md)',
    description:
      'Mục đích đầu tư, lộ trình triển khai 3 tuần và danh mục thiết bị phục vụ nghiên cứu Blockchain và bảo mật ví lạnh.',
    cid: 'QmProposalEquipmentsLab2026UIT',
  },
];

function formatNumber(val, maxDecimals = 2) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function shortAddress(addr) {
  if (!addr || addr.length < 12) return addr || '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatCountdown(secondsLeft) {
  if (secondsLeft <= 0) return 'Hết hạn biểu quyết';
  const hrs = Math.floor(secondsLeft / 3600);
  const mins = Math.floor((secondsLeft % 3600) / 60);
  const secs = secondsLeft % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `Còn ${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `Còn ${pad(mins)}:${pad(secs)}`;
}

function formatTimestamp(tsSeconds) {
  if (!tsSeconds) return '—';
  const d = new Date(Number(tsSeconds) * 1000);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatIpfsContent(data) {
  if (!data) return '';
  if (typeof data.content === 'string') {
    const trimmed = data.content.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return data.content;
      }
    }
    return data.content;
  }
  return JSON.stringify(data.content || data, null, 2);
}

function BrandMark({ size = 32, inverted = false }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="0.5"
        y="0.5"
        width="35"
        height="35"
        rx="7.5"
        fill={inverted ? '#171920' : '#0b0c0e'}
        stroke={inverted ? 'rgba(238, 240, 243, 0.18)' : 'none'}
      />
      <path d="M18 6L27.2 11.3L18 16.6L8.8 11.3L18 6Z" fill={inverted ? '#4f6bff' : '#3449ff'} />
      <path d="M8 12.7L17.1 17.95V28.8L8 23.55V12.7Z" fill="#ffffff" />
      <path d="M28 12.7L18.9 17.95V28.8L28 23.55V12.7Z" fill="#b8c2d1" />
    </svg>
  );
}

export default function App() {
  const [account, setAccount] = useState('');
  const [chainId, setChainId] = useState(null);
  const [ethBalance, setEthBalance] = useState('0');
  const [tokenBalance, setTokenBalance] = useState(0);
  const [votingPower, setVotingPower] = useState(0);
  const [currentDelegate, setCurrentDelegate] = useState('');
  const [nftOwner, setNftOwner] = useState('');
  const [tokenOwner, setTokenOwner] = useState('');
  const [nftMembers, setNftMembers] = useState([]);
  const [totalTokenSupply, setTotalTokenSupply] = useState(10000);
  const [quorumPercentage, setQuorumPercentage] = useState(
    Number(contractsConfig.quorumPercentage || 20)
  );
  const [hasNFT, setHasNFT] = useState(false);
  const [backendVerified, setBackendVerified] = useState(null);

  const [activeTab, setActiveTab] = useState('board');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activityFilter, setActivityFilter] = useState('all');
  const [proposals, setProposals] = useState([]);
  const [activities, setActivities] = useState([]);
  const [treasuryBalance, setTreasuryBalance] = useState('0.000');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState({ text: '', type: '' });

  // Chain clock offset = latestBlock.timestamp - localNowSeconds
  const [clockOffset, setClockOffset] = useState(0);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const autoRefreshedIdsRef = useRef(new Set());

  // Copy feedback state
  const [copiedKey, setCopiedKey] = useState('');

  // Proposal form state & inline field errors
  const [formTitle, setFormTitle] = useState('');
  const [formRecipient, setFormRecipient] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [formStatus, setFormStatus] = useState('');

  // IPFS modal state
  const [ipfsModalOpen, setIpfsModalOpen] = useState(false);
  const [selectedIpfsData, setSelectedIpfsData] = useState(null);
  const [loadingIpfs, setLoadingIpfs] = useState(false);

  // Deposit Treasury modal state
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState('1');
  const [depositError, setDepositError] = useState('');
  const [depositStatus, setDepositStatus] = useState('');

  // Delegation & Admin panel states
  const [delegateTarget, setDelegateTarget] = useState('');
  const [delegateError, setDelegateError] = useState('');

  const [mintNftTo, setMintNftTo] = useState('');
  const [mintNftRole, setMintNftRole] = useState('');
  const [mintNftError, setMintNftError] = useState('');

  const [mintTokenTo, setMintTokenTo] = useState('');
  const [mintTokenAmount, setMintTokenAmount] = useState('');
  const [mintTokenReason, setMintTokenReason] = useState('');
  const [mintTokenError, setMintTokenError] = useState('');

  const isWrongNetwork = Boolean(account && chainId !== null && chainId !== EXPECTED_CHAIN_ID);
  const isNftAdmin = Boolean(
    account && nftOwner && account.toLowerCase() === nftOwner.toLowerCase()
  );
  const isTokenAdmin = Boolean(
    account && tokenOwner && account.toLowerCase() === tokenOwner.toLowerCase()
  );
  const defaultRequiredQuorum = (totalTokenSupply * quorumPercentage) / 100;
  const votingSharePct =
    totalTokenSupply > 0 ? ((votingPower / totalTokenSupply) * 100).toFixed(1) : '0.0';
  const activeProposalCount = proposals.filter((p) => p.state === 1).length;
  const filterCounts = {
    all: proposals.length,
    1: proposals.filter((p) => p.state === 1).length,
    3: proposals.filter((p) => p.state === 3).length,
    4: proposals.filter((p) => p.state === 4).length,
    2: proposals.filter((p) => p.state === 2).length,
  };
  const filteredProposals =
    statusFilter === 'all'
      ? proposals
      : proposals.filter((p) => String(p.state) === statusFilter);
  const currentFilterLabel =
    PROPOSAL_FILTERS.find((f) => f.id === statusFilter)?.label || 'Tất cả';

  const activityCounts = {
    all: activities.length,
    deposit: activities.filter((a) => a.type === 'deposit').length,
    propose: activities.filter((a) => a.type === 'propose').length,
    vote: activities.filter((a) => a.type === 'vote').length,
    execute: activities.filter((a) => a.type === 'execute').length,
  };
  const filteredActivities =
    activityFilter === 'all'
      ? activities
      : activities.filter((a) => a.type === activityFilter);
  const currentActivityFilterLabel =
    ACTIVITY_FILTERS.find((f) => f.id === activityFilter)?.label || 'Tất cả';

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? '' : prev));
      }, 1800);
    } catch {
      setBanner({ text: 'Không thể sao chép vào khay nhớ tạm.', type: 'warning' });
    }
  };

  const verifyWithBackend = useCallback(async (walletAddress) => {
    if (!walletAddress) {
      setBackendVerified(null);
      return;
    }
    try {
      const resp = await fetch(`${BACKEND_URL}/api/voter-status/${walletAddress}`);
      if (resp.ok) {
        const data = await resp.json();
        setBackendVerified(data);
      } else {
        setBackendVerified(null);
      }
    } catch {
      setBackendVerified(null);
    }
  }, []);

  const loadFromBackendFallback = useCallback(async () => {
    try {
      const resp = await fetch(`${BACKEND_URL}/api/proposals`);
      if (!resp.ok) return;
      const data = await resp.json();
      setTreasuryBalance(Number(data.treasuryBalanceETH || 0).toFixed(3));
      const supply = Number(data.totalTokenSupply || 10000);
      const qPct = Number(data.quorumPercentage || contractsConfig.quorumPercentage || 20);
      setTotalTokenSupply(supply);
      setQuorumPercentage(qPct);
      const fallbackQuorum = (supply * qPct) / 100;
      const list = (data.proposals || []).map((p) => ({
        id: Number(p.id),
        proposer: p.proposer,
        recipient: p.recipient,
        amount: String(p.amount),
        title: p.title,
        ipfsCid: p.ipfsCid,
        forVotes: Number(p.forVotes),
        againstVotes: Number(p.againstVotes),
        startTime: Number(p.startTime),
        endTime: Number(p.endTime),
        executed: Boolean(p.executed),
        state: Number(p.state),
        hasVoted: false,
        snapshotBlock: p.snapshotBlock ?? null,
        snapshotSupply: Number(p.snapshotSupply ?? supply),
        requiredQuorum: Number(p.requiredQuorum ?? fallbackQuorum),
        userSnapshotVotes: null,
      }));
      setProposals(list.reverse());
    } catch {
      // Backend offline while wallet disconnected — leave clean empty state
    }
  }, []);

  const syncOnChainData = useCallback(
    async (walletAddress, providerInstance) => {
      if (!providerInstance) return;
      try {
        setRefreshing(true);
        const network = await providerInstance.getNetwork();
        const currentChainId = Number(network.chainId);
        setChainId(currentChainId);

        if (currentChainId !== EXPECTED_CHAIN_ID) {
          setProposals([]);
          setBackendVerified(null);
          return;
        }

        const latestBlock = await providerInstance.getBlock('latest');
        if (latestBlock && latestBlock.timestamp) {
          setClockOffset(Number(latestBlock.timestamp) - Math.floor(Date.now() / 1000));
        }

        const tokenContract = new ethers.Contract(
          contractsConfig.ClubGovToken,
          ClubGovTokenAbi,
          providerInstance
        );
        const nftContract = new ethers.Contract(
          contractsConfig.ClubMembershipNFT,
          ClubMembershipNFTAbi,
          providerInstance
        );
        const daoContract = new ethers.Contract(
          contractsConfig.ClubDAO,
          ClubDAOAbi,
          providerInstance
        );

        const [treasuryWei, supplyWei, quorumPctRaw, countRaw, nftOwnerAddr, tokenOwnerAddr, nftSupplyRaw] =
          await Promise.all([
            daoContract.getTreasuryBalance(),
            tokenContract.totalSupply(),
            daoContract.quorumPercentage(),
            daoContract.proposalCount(),
            nftContract.owner().catch(() => ''),
            tokenContract.owner().catch(() => ''),
            nftContract.totalSupply().catch(() => 0n),
          ]);

        const parsedSupply = parseFloat(ethers.formatEther(supplyWei));
        const parsedQuorumPct = Number(quorumPctRaw);
        setTreasuryBalance(parseFloat(ethers.formatEther(treasuryWei)).toFixed(3));
        setTotalTokenSupply(parsedSupply);
        setQuorumPercentage(parsedQuorumPct);
        setNftOwner(nftOwnerAddr || '');
        setTokenOwner(tokenOwnerAddr || '');

        // Danh sách hội viên đang sở hữu Soulbound NFT
        try {
          const totalCards = Number(nftSupplyRaw);
          const membersList = [];
          for (let idx = 0; idx < totalCards; idx++) {
            const tokenId = await nftContract.tokenByIndex(idx);
            const [holder, role] = await Promise.all([
              nftContract.ownerOf(tokenId),
              nftContract.memberRoles(tokenId),
            ]);
            membersList.push({
              tokenId: Number(tokenId),
              address: holder,
              role: role || 'Thành viên chính thức',
            });
          }
          membersList.sort((a, b) => a.tokenId - b.tokenId);
          setNftMembers(membersList);
        } catch {
          setNftMembers([]);
        }

        if (walletAddress) {
          const [ethWei, tokWei, isMem, votesWei, delegateeAddr] = await Promise.all([
            providerInstance.getBalance(walletAddress),
            tokenContract.balanceOf(walletAddress),
            nftContract.isMember(walletAddress),
            tokenContract.getVotes(walletAddress).catch(() => null),
            tokenContract.delegates(walletAddress).catch(() => ''),
          ]);
          const parsedTok = parseFloat(ethers.formatEther(tokWei));
          const parsedVotes =
            votesWei !== null ? parseFloat(ethers.formatEther(votesWei)) : parsedTok;
          setEthBalance(parseFloat(ethers.formatEther(ethWei)).toFixed(4));
          setTokenBalance(parsedTok);
          setVotingPower(parsedVotes);
          setCurrentDelegate(delegateeAddr || '');
          setHasNFT(Boolean(isMem));
          verifyWithBackend(walletAddress);
        }

        const totalCount = Number(countRaw);
        const list = [];
        const fallbackQuorum = (parsedSupply * parsedQuorumPct) / 100;

        for (let i = 1; i <= totalCount; i++) {
          const p = await daoContract.getProposal(i);
          let voted = false;
          let snapshotBlock = null;
          let snapshotSupply = parsedSupply;
          let requiredQuorum = fallbackQuorum;
          let userSnapshotVotes = null;

          if (walletAddress) {
            try {
              voted = await daoContract.hasVoted(i, walletAddress);
            } catch {
              voted = false;
            }
          }

          try {
            const snap = await daoContract.getProposalSnapshot(i);
            snapshotBlock = Number(snap[0]);
            snapshotSupply = parseFloat(ethers.formatEther(snap[1]));
            requiredQuorum = parseFloat(ethers.formatEther(snap[2]));

            if (walletAddress && snapshotBlock !== null) {
              try {
                const pastVotes = await tokenContract.getPastVotes(walletAddress, snapshotBlock);
                userSnapshotVotes = parseFloat(ethers.formatEther(pastVotes));
              } catch {
                userSnapshotVotes = null;
              }
            }
          } catch {
            // Fallback for older deployed contract bytecode without getProposalSnapshot
          }

          list.push({
            id: Number(p[0]),
            proposer: p[1],
            recipient: p[2],
            amount: ethers.formatEther(p[3]),
            title: p[4],
            ipfsCid: p[5],
            forVotes: parseFloat(ethers.formatEther(p[6])),
            againstVotes: parseFloat(ethers.formatEther(p[7])),
            startTime: Number(p[8]),
            endTime: Number(p[9]),
            executed: Boolean(p[10]),
            state: Number(p[11]),
            hasVoted: Boolean(voted),
            snapshotBlock,
            snapshotSupply,
            requiredQuorum,
            userSnapshotVotes,
          });
        }

        setProposals(list.reverse());

        // Đọc toàn bộ nhật ký sự kiện on-chain từ ClubDAO
        try {
          const [depositLogs, createdLogs, votedLogs, executedLogs] = await Promise.all([
            daoContract.queryFilter(daoContract.filters.TreasuryDeposited(), 0, 'latest'),
            daoContract.queryFilter(daoContract.filters.ProposalCreated(), 0, 'latest'),
            daoContract.queryFilter(daoContract.filters.Voted(), 0, 'latest'),
            daoContract.queryFilter(daoContract.filters.ProposalExecuted(), 0, 'latest'),
          ]);

          const rawEvents = [];

          for (const log of depositLogs) {
            const sender = log.args?.sender ?? log.args?.[0];
            const amountWei = log.args?.amount ?? log.args?.[1];
            rawEvents.push({
              key: `${log.transactionHash}-${log.index}`,
              type: 'deposit',
              badgeLabel: 'Nạp quỹ',
              badgeSlug: 'succeeded',
              blockNumber: log.blockNumber,
              logIndex: log.index,
              txHash: log.transactionHash,
              actor: sender,
              summary: `Nạp ${formatNumber(ethers.formatEther(amountWei), 4)} ETH vào Quỹ Treasury`,
              detail: `Người gửi: ${shortAddress(sender)}`,
            });
          }

          for (const log of createdLogs) {
            const propId = Number(log.args?.proposalId ?? log.args?.[0]);
            const proposer = log.args?.proposer ?? log.args?.[1];
            const recipient = log.args?.recipient ?? log.args?.[2];
            const amountWei = log.args?.amount ?? log.args?.[3];
            const title = log.args?.title ?? log.args?.[4];
            rawEvents.push({
              key: `${log.transactionHash}-${log.index}`,
              type: 'propose',
              badgeLabel: 'Tạo đề xuất',
              badgeSlug: 'active',
              blockNumber: log.blockNumber,
              logIndex: log.index,
              txHash: log.transactionHash,
              actor: proposer,
              summary: `Tạo Đề xuất #${String(propId).padStart(2, '0')}: ${title}`,
              detail: `Xin giải ngân ${formatNumber(ethers.formatEther(amountWei), 4)} ETH cho ${shortAddress(recipient)} · Bởi ${shortAddress(proposer)}`,
            });
          }

          for (const log of votedLogs) {
            const propId = Number(log.args?.proposalId ?? log.args?.[0]);
            const voter = log.args?.voter ?? log.args?.[1];
            const support = Number(log.args?.support ?? log.args?.[2]);
            const weightWei = log.args?.weight ?? log.args?.[3];
            rawEvents.push({
              key: `${log.transactionHash}-${log.index}`,
              type: 'vote',
              badgeLabel: support === 1 ? 'Tán thành' : 'Phản đối',
              badgeSlug: support === 1 ? 'succeeded' : 'defeated',
              blockNumber: log.blockNumber,
              logIndex: log.index,
              txHash: log.transactionHash,
              actor: voter,
              summary: `Bỏ phiếu ${support === 1 ? 'Tán thành' : 'Phản đối'} Đề xuất #${String(propId).padStart(2, '0')} (${formatNumber(ethers.formatEther(weightWei), 2)} CGT)`,
              detail: `Cử tri: ${shortAddress(voter)}`,
            });
          }

          for (const log of executedLogs) {
            const propId = Number(log.args?.proposalId ?? log.args?.[0]);
            const recipient = log.args?.recipient ?? log.args?.[1];
            const amountWei = log.args?.amount ?? log.args?.[2];
            rawEvents.push({
              key: `${log.transactionHash}-${log.index}`,
              type: 'execute',
              badgeLabel: 'Giải ngân',
              badgeSlug: 'executed',
              blockNumber: log.blockNumber,
              logIndex: log.index,
              txHash: log.transactionHash,
              actor: recipient,
              summary: `Tự động giải ngân ${formatNumber(ethers.formatEther(amountWei), 4)} ETH cho Đề xuất #${String(propId).padStart(2, '0')}`,
              detail: `Ví thụ hưởng: ${shortAddress(recipient)}`,
            });
          }

          const uniqueBlocks = [...new Set(rawEvents.map((ev) => ev.blockNumber))];
          const blockTimestamps = {};
          await Promise.all(
            uniqueBlocks.map(async (bn) => {
              try {
                const blk = await providerInstance.getBlock(bn);
                if (blk) blockTimestamps[bn] = Number(blk.timestamp);
              } catch {
                blockTimestamps[bn] = 0;
              }
            })
          );

          const enriched = rawEvents
            .map((ev) => ({
              ...ev,
              timestamp: blockTimestamps[ev.blockNumber] || 0,
            }))
            .sort((a, b) =>
              b.blockNumber !== a.blockNumber
                ? b.blockNumber - a.blockNumber
                : b.logIndex - a.logIndex
            );

          setActivities(enriched);
        } catch (evErr) {
          console.warn('Không thể tải nhật ký sự kiện on-chain:', evErr);
        }
      } catch (err) {
        console.warn('Không thể đồng bộ dữ liệu on-chain:', err);
      } finally {
        setRefreshing(false);
      }
    },
    [verifyWithBackend]
  );

  // Initial load & wallet event subscriptions
  useEffect(() => {
    if (!window.ethereum) {
      loadFromBackendFallback();
      return;
    }

    const provider = new ethers.BrowserProvider(window.ethereum);
    provider
      .send('eth_accounts', [])
      .then((accs) => {
        if (accs.length > 0) {
          setAccount(accs[0]);
          syncOnChainData(accs[0], provider);
        } else {
          loadFromBackendFallback();
        }
      })
      .catch(() => {
        loadFromBackendFallback();
      });

    const handleAccountsChanged = (accounts) => {
      if (accounts.length > 0) {
        const nextAcc = accounts[0];
        setAccount(nextAcc);
        const nextProvider = new ethers.BrowserProvider(window.ethereum);
        syncOnChainData(nextAcc, nextProvider);
      } else {
        setAccount('');
        setChainId(null);
        setEthBalance('0');
        setTokenBalance(0);
        setVotingPower(0);
        setCurrentDelegate('');
        setHasNFT(false);
        setBackendVerified(null);
        setActivities([]);
        loadFromBackendFallback();
      }
    };

    const handleChainChanged = () => {
      window.location.reload();
    };

    window.ethereum.on('accountsChanged', handleAccountsChanged);
    window.ethereum.on('chainChanged', handleChainChanged);

    return () => {
      window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
      window.ethereum.removeListener('chainChanged', handleChainChanged);
    };
  }, [syncOnChainData, loadFromBackendFallback]);

  // 1-second live countdown ticker + automatic refresh when an active proposal expires
  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const chainNow = nowSec + clockOffset;
    const justExpired = proposals.find(
      (p) => p.state === 1 && p.endTime <= chainNow && !autoRefreshedIdsRef.current.has(p.id)
    );
    if (justExpired) {
      autoRefreshedIdsRef.current.add(justExpired.id);
      if (window.ethereum && account) {
        syncOnChainData(account, new ethers.BrowserProvider(window.ethereum));
      } else {
        loadFromBackendFallback();
      }
    }
  }, [nowSec, clockOffset, proposals, account, syncOnChainData, loadFromBackendFallback]);

  // Close modals on Escape
  useEffect(() => {
    if (!ipfsModalOpen && !depositModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIpfsModalOpen(false);
        setSelectedIpfsData(null);
        setDepositModalOpen(false);
        setDepositError('');
        setDepositStatus('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ipfsModalOpen, depositModalOpen]);

  const connectWallet = async () => {
    if (!window.ethereum) {
      setBanner({
        text: 'Trình duyệt chưa cài đặt ví MetaMask. Vui lòng cài extension MetaMask để ký giao dịch.',
        type: 'danger',
      });
      return;
    }
    try {
      setLoading(true);
      const provider = new ethers.BrowserProvider(window.ethereum);
      const accounts = await provider.send('eth_requestAccounts', []);
      const currentAccount = accounts[0];
      setAccount(currentAccount);
      await syncOnChainData(currentAccount, provider);
      setBanner({ text: 'Đã kết nối ví MetaMask thành công.', type: 'success' });
    } catch (err) {
      setBanner({ text: `Không thể kết nối ví: ${err.message}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const switchToLocalNetwork = async () => {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: EXPECTED_CHAIN_HEX }],
      });
    } catch (switchErr) {
      if (switchErr.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: EXPECTED_CHAIN_HEX,
                chainName: 'Hardhat Local',
                rpcUrls: ['http://127.0.0.1:8545'],
                nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
              },
            ],
          });
        } catch (addErr) {
          setBanner({ text: `Không thể thêm mạng Hardhat Local: ${addErr.message}`, type: 'danger' });
        }
      } else {
        setBanner({ text: `Không thể chuyển mạng: ${switchErr.message}`, type: 'danger' });
      }
    }
  };

  const handleManualRefresh = async () => {
    autoRefreshedIdsRef.current.clear();
    if (window.ethereum && account) {
      await syncOnChainData(account, new ethers.BrowserProvider(window.ethereum));
    } else {
      await loadFromBackendFallback();
    }
    setBanner({ text: 'Đã đồng bộ trạng thái mới nhất từ Blockchain.', type: 'success' });
  };

  const validateProposalForm = () => {
    const errors = {};
    const title = formTitle.trim();
    const recipient = formRecipient.trim();
    const description = formDescription.trim();
    const amountNum = Number(formAmount);
    const treasuryNum = Number(treasuryBalance);

    if (!title) {
      errors.title = 'Nhập tiêu đề đề xuất.';
    }
    if (!recipient || !ethers.isAddress(recipient)) {
      errors.recipient = 'Nhập địa chỉ ví Ethereum hợp lệ (bắt đầu bằng 0x, đủ 42 ký tự).';
    }
    if (!formAmount || !Number.isFinite(amountNum) || amountNum <= 0) {
      errors.amount = 'Nhập số lượng ETH lớn hơn 0.';
    } else if (treasuryNum > 0 && amountNum > treasuryNum) {
      errors.amount = `Số tiền vượt quá số dư quỹ Treasury hiện tại (${treasuryBalance} ETH).`;
    }
    if (!description) {
      errors.description = 'Nhập nội dung kế hoạch và mục đích giải ngân để lưu lên IPFS.';
    }
    return errors;
  };

  const handleCreateProposal = async (e) => {
    e.preventDefault();
    setFormStatus('');

    if (!account) {
      setBanner({ text: 'Vui lòng kết nối ví MetaMask trước khi tạo đề xuất.', type: 'warning' });
      return;
    }
    if (isWrongNetwork) {
      setBanner({ text: 'Ví đang ở sai mạng. Hãy chuyển sang Hardhat Local (31337).', type: 'danger' });
      return;
    }
    if (!hasNFT) {
      setBanner({
        text: 'Ví hiện tại không sở hữu Thẻ thành viên NFT nên không có quyền tạo đề xuất.',
        type: 'danger',
      });
      return;
    }

    const errors = validateProposalForm();
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormStatus(`Có ${Object.keys(errors).length} trường cần kiểm tra lại trước khi gửi.`);
      return;
    }

    try {
      setLoading(true);
      setFormStatus('Bước 1/2: Đang tải hồ sơ đề xuất lên IPFS...');

      const resp = await fetch(`${BACKEND_URL}/api/ipfs/upload-proposal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formTitle.trim(),
          description: formDescription.trim(),
          financialDetails: {
            amountETH: formAmount.trim(),
            recipient: formRecipient.trim(),
          },
          governanceCategory: 'Đầu tư thiết bị và hoạt động câu lạc bộ',
        }),
      });

      if (!resp.ok) {
        const errPayload = await resp.json().catch(() => ({}));
        throw new Error(
          errPayload.detail || 'Dịch vụ IPFS Backend không phản hồi. Hãy kiểm tra Backend cổng 8000.'
        );
      }

      const ipfsPayload = await resp.json();
      if (!ipfsPayload.cid) {
        throw new Error('Không nhận được mã CID từ dịch vụ IPFS.');
      }
      const ipfsCid = ipfsPayload.cid;

      setFormStatus('Bước 2/2: Chờ xác nhận giao dịch propose() trên MetaMask...');
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const daoContract = new ethers.Contract(contractsConfig.ClubDAO, ClubDAOAbi, signer);

      const tx = await daoContract.propose(
        formRecipient.trim(),
        ethers.parseEther(formAmount.trim()),
        formTitle.trim(),
        ipfsCid
      );
      await tx.wait();

      setFormTitle('');
      setFormRecipient('');
      setFormAmount('');
      setFormDescription('');
      setFormErrors({});
      setFormStatus('');
      setActiveTab('board');
      setBanner({
        text: `Đã tạo đề xuất thành công trên Blockchain. Mã IPFS CID: ${ipfsCid}`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setFormStatus(`Gửi đề xuất thất bại: ${reason}`);
      setBanner({ text: `Lỗi tạo đề xuất: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const handleVote = async (proposalId, support) => {
    if (!account) {
      setBanner({ text: 'Vui lòng kết nối ví MetaMask để biểu quyết.', type: 'warning' });
      return;
    }
    if (isWrongNetwork) {
      setBanner({ text: 'Hãy chuyển ví sang mạng Hardhat Local (31337).', type: 'danger' });
      return;
    }

    try {
      setLoading(true);
      setBanner({ text: 'Đang chờ xác nhận giao dịch biểu quyết trên MetaMask...', type: 'warning' });

      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const daoContract = new ethers.Contract(contractsConfig.ClubDAO, ClubDAOAbi, signer);

      const tx = await daoContract.vote(proposalId, support);
      await tx.wait();

      setBanner({
        text: `Đã ghi nhận phiếu ${support === 1 ? 'Tán thành' : 'Phản đối'} cho đề xuất #${proposalId}.`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setBanner({ text: `Lỗi biểu quyết: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const handleExecute = async (proposalId) => {
    if (!account) {
      setBanner({ text: 'Vui lòng kết nối ví MetaMask để kích hoạt giải ngân.', type: 'warning' });
      return;
    }
    if (isWrongNetwork) {
      setBanner({ text: 'Hãy chuyển ví sang mạng Hardhat Local (31337).', type: 'danger' });
      return;
    }

    try {
      setLoading(true);
      setBanner({
        text: `Đang chờ xác nhận giao dịch giải ngân đề xuất #${proposalId}...`,
        type: 'warning',
      });

      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const daoContract = new ethers.Contract(contractsConfig.ClubDAO, ClubDAOAbi, signer);

      const tx = await daoContract.execute(proposalId);
      await tx.wait();

      setBanner({
        text: `Đề xuất #${proposalId} đã được thực thi và giải ngân tự động từ Treasury.`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setBanner({ text: `Lỗi thực thi giải ngân: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceTime = async () => {
    try {
      setLoading(true);
      setBanner({ text: 'Đang tua nhanh thời gian khối thêm 5 phút...', type: 'warning' });
      const resp = await fetch(`${BACKEND_URL}/api/time/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: 320 }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.detail || 'Backend không thể tua thời gian Hardhat Node.');
      }

      autoRefreshedIdsRef.current.clear();
      if (window.ethereum && account) {
        await syncOnChainData(account, new ethers.BrowserProvider(window.ethereum));
      } else {
        await loadFromBackendFallback();
      }
      setBanner({
        text: 'Đã tua qua hạn biểu quyết (+320 giây). Các đề xuất đạt Quorum đã sẵn sàng giải ngân.',
        type: 'success',
      });
    } catch (err) {
      setBanner({ text: `Lỗi tua thời gian: ${err.message}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerBot = async () => {
    try {
      setLoading(true);
      setBanner({
        text: 'Bot Web3.py đang quét các đề xuất đã hết hạn và đạt Quorum...',
        type: 'warning',
      });

      const resp = await fetch(`${BACKEND_URL}/api/bot/auto-execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ execute_now: true }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.detail || 'Lỗi khi gọi API Bot Web3.py.');
      }

      const results = data.executedResults || [];
      const succeeded = results.filter((item) => item.txHash);
      const failed = results.filter((item) => item.error);

      if (succeeded.length > 0) {
        const ids = succeeded.map((item) => `#${item.proposalId}`).join(', ');
        setBanner({
          text: `Bot Web3.py đã tự động giải ngân ${succeeded.length} đề xuất (${ids}).`,
          type: 'success',
        });
      } else if (failed.length > 0) {
        setBanner({
          text: `Bot không thể thực thi đề xuất #${failed[0].proposalId}: ${failed[0].error}`,
          type: 'danger',
        });
      } else {
        setBanner({
          text: 'Chưa có đề xuất nào hết hạn và đạt đủ điều kiện Quorum để giải ngân.',
          type: 'warning',
        });
      }

      if (window.ethereum && account) {
        await syncOnChainData(account, new ethers.BrowserProvider(window.ethereum));
      } else {
        await loadFromBackendFallback();
      }
    } catch (err) {
      setBanner({ text: `Lỗi Bot tự động giải ngân: ${err.message}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const fetchIpfsDetail = async (cid) => {
    setIpfsModalOpen(true);
    setLoadingIpfs(true);
    setSelectedIpfsData({ cid, content: '' });

    try {
      const resp = await fetch(`${BACKEND_URL}/api/ipfs/${encodeURIComponent(cid)}`);
      if (resp.ok) {
        const data = await resp.json();
        setSelectedIpfsData(data);
      } else {
        setSelectedIpfsData({
          cid,
          content: `Không tải được nội dung từ Backend cho CID ${cid}. Hãy kiểm tra dịch vụ Backend cổng 8000.`,
        });
      }
    } catch {
      setSelectedIpfsData({
        cid,
        content: `Không thể kết nối Backend IPFS tại ${BACKEND_URL}. Mã CID ghi nhận on-chain: ${cid}`,
      });
    } finally {
      setLoadingIpfs(false);
    }
  };

  const closeIpfsModal = () => {
    setIpfsModalOpen(false);
    setSelectedIpfsData(null);
  };

  const openDepositModal = () => {
    setDepositError('');
    setDepositStatus('');
    setDepositModalOpen(true);
  };

  const closeDepositModal = () => {
    if (loading) return;
    setDepositModalOpen(false);
    setDepositError('');
    setDepositStatus('');
  };

  const handleDepositTreasury = async (e) => {
    e.preventDefault();
    setDepositError('');
    setDepositStatus('');

    if (!account) {
      setDepositError('Vui lòng kết nối ví MetaMask trước khi nạp quỹ.');
      return;
    }
    if (isWrongNetwork) {
      setDepositError(`Ví đang ở sai mạng. Hãy chuyển sang Hardhat Local (Chain ${EXPECTED_CHAIN_ID}).`);
      return;
    }

    const rawAmount = depositAmount.trim();
    const numericAmount = Number(rawAmount);
    if (!rawAmount || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setDepositError('Nhập số lượng ETH lớn hơn 0.');
      return;
    }
    if (numericAmount >= Number(ethBalance)) {
      setDepositError(`Số ETH nạp phải nhỏ hơn số dư ví hiện tại (${ethBalance} ETH) để chừa phí gas.`);
      return;
    }

    try {
      setLoading(true);
      setDepositStatus('Đang chờ xác nhận giao dịch nạp ETH trên MetaMask...');

      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const tx = await signer.sendTransaction({
        to: contractsConfig.ClubDAO,
        value: ethers.parseEther(rawAmount),
      });

      setDepositStatus('Giao dịch đã gửi, đang chờ xác nhận trên khối...');
      await tx.wait();

      setDepositModalOpen(false);
      setDepositAmount('1');
      setDepositStatus('');
      setBanner({
        text: `Đã nạp thành công ${rawAmount} ETH vào Quỹ Treasury (Tx: ${shortAddress(tx.hash)}).`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setDepositError(`Giao dịch nạp quỹ thất bại: ${reason}`);
      setDepositStatus('');
    } finally {
      setLoading(false);
    }
  };

  // Chức năng 5: Ủy quyền biểu quyết (ERC20Votes delegate)
  const handleDelegateVotes = async (e) => {
    e.preventDefault();
    setDelegateError('');

    if (!account) {
      setDelegateError('Vui lòng kết nối ví MetaMask trước.');
      return;
    }
    if (isWrongNetwork) {
      setDelegateError(`Hãy chuyển sang mạng Hardhat Local (Chain ${EXPECTED_CHAIN_ID}).`);
      return;
    }

    const target = delegateTarget.trim();
    if (!target || !ethers.isAddress(target)) {
      setDelegateError('Nhập địa chỉ ví Ethereum hợp lệ (0x..., đủ 42 ký tự).');
      return;
    }

    try {
      setLoading(true);
      setBanner({ text: 'Đang chờ xác nhận giao dịch ủy quyền biểu quyết trên MetaMask...', type: 'warning' });
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const tokenContract = new ethers.Contract(
        contractsConfig.ClubGovToken,
        ClubGovTokenAbi,
        signer
      );

      const tx = await tokenContract.delegate(target);
      await tx.wait();

      setDelegateTarget('');
      const isSelf = target.toLowerCase() === account.toLowerCase();
      setBanner({
        text: isSelf
          ? 'Đã khôi phục quyền tự biểu quyết (self-delegate) cho ví hiện tại.'
          : `Đã ủy quyền biểu quyết CGT sang ví ${shortAddress(target)}.`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setDelegateError(`Ủy quyền thất bại: ${reason}`);
      setBanner({ text: `Lỗi ủy quyền biểu quyết: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  // Chức năng 4A: Cấp thẻ Soulbound NFT cho thành viên mới (Admin)
  const handleMintMemberNFT = async (e) => {
    e.preventDefault();
    setMintNftError('');

    if (!isNftAdmin) {
      setMintNftError('Chỉ ví Quản trị hợp đồng NFT (Owner) mới có quyền cấp thẻ.');
      return;
    }
    const target = mintNftTo.trim();
    const role = mintNftRole.trim();
    if (!target || !ethers.isAddress(target)) {
      setMintNftError('Nhập địa chỉ ví thành viên hợp lệ (0x...).');
      return;
    }
    if (!role) {
      setMintNftError('Nhập vai trò hoặc ban chuyên môn của thành viên.');
      return;
    }

    try {
      setLoading(true);
      setBanner({ text: 'Đang chờ xác nhận giao dịch cấp Thẻ Soulbound NFT...', type: 'warning' });
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const nftContract = new ethers.Contract(
        contractsConfig.ClubMembershipNFT,
        ClubMembershipNFTAbi,
        signer
      );

      const tx = await nftContract.mintMemberCard(target, role);
      await tx.wait();

      setMintNftTo('');
      setMintNftRole('');
      setBanner({
        text: `Đã cấp Thẻ Soulbound NFT cho ví ${shortAddress(target)} (${role}).`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setMintNftError(`Cấp thẻ thất bại: ${reason}`);
      setBanner({ text: `Lỗi cấp Thẻ NFT: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  // Chức năng 4B: Thu hồi thẻ Soulbound NFT (Admin)
  const handleRevokeMemberNFT = async (tokenId, holderAddress) => {
    if (!isNftAdmin) return;
    try {
      setLoading(true);
      setBanner({
        text: `Đang chờ xác nhận thu hồi Thẻ NFT #${tokenId} của ví ${shortAddress(holderAddress)}...`,
        type: 'warning',
      });
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const nftContract = new ethers.Contract(
        contractsConfig.ClubMembershipNFT,
        ClubMembershipNFTAbi,
        signer
      );

      const tx = await nftContract.revokeMemberCard(tokenId);
      await tx.wait();

      setBanner({
        text: `Đã thu hồi thành công Thẻ Soulbound NFT #${tokenId}.`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setBanner({ text: `Lỗi thu hồi thẻ NFT: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  // Chức năng 4C: Phát hành thêm Token CGT (Admin)
  const handleMintGovToken = async (e) => {
    e.preventDefault();
    setMintTokenError('');

    if (!isTokenAdmin) {
      setMintTokenError('Chỉ ví Quản trị hợp đồng Token (Owner) mới có quyền phát hành CGT.');
      return;
    }
    const target = mintTokenTo.trim();
    const rawAmount = mintTokenAmount.trim();
    const reasonText = mintTokenReason.trim() || 'Thưởng đóng góp thành viên';

    if (!target || !ethers.isAddress(target)) {
      setMintTokenError('Nhập địa chỉ ví nhận token hợp lệ (0x...).');
      return;
    }
    if (!rawAmount || !Number.isFinite(Number(rawAmount)) || Number(rawAmount) <= 0) {
      setMintTokenError('Nhập số lượng CGT lớn hơn 0.');
      return;
    }

    try {
      setLoading(true);
      setBanner({ text: 'Đang chờ xác nhận giao dịch phát hành Token CGT...', type: 'warning' });
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const tokenContract = new ethers.Contract(
        contractsConfig.ClubGovToken,
        ClubGovTokenAbi,
        signer
      );

      const tx = await tokenContract.mint(target, ethers.parseEther(rawAmount), reasonText);
      await tx.wait();

      setMintTokenTo('');
      setMintTokenAmount('');
      setMintTokenReason('');
      setBanner({
        text: `Đã phát hành ${formatNumber(rawAmount, 2)} CGT cho ví ${shortAddress(target)}.`,
        type: 'success',
      });
      await syncOnChainData(account, provider);
    } catch (err) {
      const reason = err.reason || err.shortMessage || err.message;
      setMintTokenError(`Phát hành token thất bại: ${reason}`);
      setBanner({ text: `Lỗi phát hành CGT: ${reason}`, type: 'danger' });
    } finally {
      setLoading(false);
    }
  };

  const chainNow = nowSec + clockOffset;

  return (
    <div className="page-shell">
      {/* FIXED TOP HEADER */}
      <header className="site-header">
        <div className="wrap header-inner">
          <a className="skip-link" href="#main-content">
            Chuyển đến nội dung chính
          </a>

          <div className="brand-group">
            <button
              type="button"
              className="wordmark"
              onClick={() => setActiveTab('board')}
            >
              <BrandMark size={32} />
              <span>UIT DAO</span>
            </button>

            <nav className="primary-nav" aria-label="Điều hướng chính">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="nav-tab"
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="wallet-bar">
            {account ? (
              <>
                {hasNFT && <span className="role-tag role-tag--member">Hội viên NFT</span>}
                <div
                  className="wallet-chip"
                  title={`${account} · ${formatNumber(tokenBalance, 2)} CGT · ${ethBalance} ETH`}
                >
                  <span>{shortAddress(account)}</span>
                  <span className="wallet-divider" aria-hidden="true" />
                  <span className="wallet-balance">{formatNumber(tokenBalance, 0)} CGT</span>
                  <span className="wallet-divider wallet-eth-part" aria-hidden="true" />
                  <span className="wallet-eth-part">{Number(ethBalance).toFixed(2)} ETH</span>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                onClick={connectWallet}
                disabled={loading}
              >
                Kết nối MetaMask
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE / TABLET SECONDARY NAV */}
      <nav className="mobile-nav" aria-label="Điều hướng di động">
        <div className="wrap mobile-nav-inner">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="nav-tab"
              aria-current={activeTab === item.id ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      {/* MAIN CONTENT */}
      <main id="main-content" className="main-content">
        <div className="wrap">
          {/* MASTHEAD */}
          <section className="masthead" aria-labelledby="page-heading">
            <div className="masthead-top">
              <div className="masthead-copy">
                <p className="eyebrow">
                  <span>Câu lạc bộ Sinh viên UIT · IS355</span>
                  <span className="eyebrow-sep" aria-hidden="true">
                    /
                  </span>
                  <span
                    className={`network-pill ${isWrongNetwork ? 'network-pill--warn' : ''}`}
                  >
                    {isWrongNetwork
                      ? `Sai mạng: Chain ${chainId} (yêu cầu ${EXPECTED_CHAIN_ID})`
                      : `Hardhat Local · Chain ${chainId || EXPECTED_CHAIN_ID}`}
                  </span>
                  {backendVerified && (
                    <>
                      <span className="eyebrow-sep" aria-hidden="true">
                        /
                      </span>
                      <span className="eyebrow-verified">Đã xác thực Web3.py</span>
                    </>
                  )}
                </p>
                <h1 id="page-heading" className="page-title">
                  Quản trị ngân quỹ phi tập trung
                </h1>
                <p className="page-lead">
                  Ngân quỹ nằm trên hợp đồng thông minh, biểu quyết chốt theo snapshot block và tự
                  động giải ngân khi đạt Quorum.
                </p>
              </div>

              <div className="masthead-controls" aria-label="Công cụ kiểm thử và đồng bộ">
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={handleManualRefresh}
                  disabled={loading || refreshing}
                >
                  {refreshing ? 'Đang đồng bộ...' : 'Làm mới dữ liệu'}
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={handleAdvanceTime}
                  disabled={loading}
                >
                  Tua nhanh 5 phút
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={handleTriggerBot}
                  disabled={loading}
                >
                  Chạy bot giải ngân
                </button>
              </div>
            </div>

            {/* WRONG NETWORK WARNING */}
            {isWrongNetwork && (
              <div className="banner banner--danger" role="alert">
                <p className="banner-text">
                  MetaMask đang kết nối Chain ID {chainId}. Vui lòng chuyển sang Hardhat Local
                  (Chain ID {EXPECTED_CHAIN_ID}) để tương tác với hợp đồng DAO.
                </p>
                <div className="banner-actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--compact"
                    onClick={switchToLocalNetwork}
                  >
                    Chuyển mạng 31337
                  </button>
                </div>
              </div>
            )}

            {/* FEEDBACK BANNER */}
            {banner.text && (
              <div className={`banner banner--${banner.type || 'info'}`} role="status">
                <p className="banner-text">{banner.text}</p>
                <div className="banner-actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    onClick={() => setBanner({ text: '', type: '' })}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}

            {/* 4-COLUMN LEDGER METRICS STRIP */}
            <div className="metrics-strip" aria-label="Tổng quan ngân quỹ và quản trị">
              <div className="metric-cell">
                <div className="metric-label-row">
                  <span className="metric-label">Ngân quỹ Treasury</span>
                  <button
                    type="button"
                    className="metric-action"
                    onClick={openDepositModal}
                  >
                    Nạp quỹ ETH
                  </button>
                </div>
                <div className="metric-value metric-value--accent">{treasuryBalance} ETH</div>
                <span className="metric-note">Tự động giải ngân on-chain</span>
              </div>

              <div className="metric-cell">
                <span className="metric-label">Tổng đề xuất</span>
                <div className="metric-value">{proposals.length}</div>
                <span className="metric-note">{activeProposalCount} đề xuất đang mở biểu quyết</span>
              </div>

              <div className="metric-cell">
                <span className="metric-label">Ngưỡng Quorum</span>
                <div className="metric-value">{quorumPercentage}%</div>
                <span className="metric-note num">
                  Tối thiểu {formatNumber(defaultRequiredQuorum, 0)} /{' '}
                  {formatNumber(totalTokenSupply, 0)} CGT
                </span>
              </div>

              <div className="metric-cell">
                <span className="metric-label">Quyền biểu quyết của bạn</span>
                <div className="metric-value">{formatNumber(votingPower, 0)} CGT</div>
                <span className="metric-note num">
                  {account
                    ? `${votingSharePct}% tổng cung · ${
                        hasNFT ? 'Có quyền đề xuất' : 'Chỉ biểu quyết'
                      }`
                    : 'Kết nối ví để xem số dư'}
                </span>
              </div>
            </div>
          </section>

          {/* TAB 1: PROPOSAL BOARD */}
          {activeTab === 'board' && (
            <section aria-labelledby="board-heading">
              <div className="section-head">
                <div>
                  <h2 id="board-heading" className="section-title">
                    Danh sách đề xuất biểu quyết
                  </h2>
                  <p className="section-sub">
                    Sức nặng phiếu bầu và Quorum được cố định tại snapshot block lúc tạo đề xuất.
                  </p>
                </div>

                <button
                  type="button"
                  className={account ? 'btn btn--primary' : 'btn btn--ink'}
                  onClick={() => setActiveTab('propose')}
                >
                  Tạo đề xuất mới
                </button>
              </div>

              <div className="filter-bar" role="group" aria-label="Lọc đề xuất theo trạng thái">
                {PROPOSAL_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`filter-btn ${statusFilter === f.id ? 'filter-btn--active' : ''}`}
                    aria-pressed={statusFilter === f.id}
                    onClick={() => setStatusFilter(f.id)}
                  >
                    <span>{f.label}</span>
                    <span className="filter-count num">{filterCounts[f.id] ?? 0}</span>
                  </button>
                ))}
              </div>

              {proposals.length === 0 ? (
                <div className="empty-state">
                  <h3>Chưa có đề xuất nào trên hệ thống</h3>
                  <p>
                    Kết nối ví sở hữu Thẻ thành viên NFT để khởi tạo đề xuất giải ngân đầu tiên
                    cho câu lạc bộ, hoặc xem quy chế quản trị trên IPFS.
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setActiveTab(account ? 'propose' : 'ipfs')}
                  >
                    {account ? 'Đi tới biểu mẫu tạo đề xuất' : 'Xem tài liệu quản trị IPFS'}
                  </button>
                </div>
              ) : filteredProposals.length === 0 ? (
                <div className="empty-state">
                  <h3>Không có đề xuất nào ở trạng thái “{currentFilterLabel}”</h3>
                  <p>
                    Hiện chưa có đề xuất nào khớp với bộ lọc đang chọn. Chuyển về chế độ xem tất
                    cả để theo dõi toàn bộ danh sách.
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setStatusFilter('all')}
                  >
                    Xem tất cả đề xuất
                  </button>
                </div>
              ) : (
                <div className="proposal-list">
                  {filteredProposals.map((prop) => {
                    const totalVotes = prop.forVotes + prop.againstVotes;
                    const forPercent = totalVotes > 0 ? (prop.forVotes / totalVotes) * 100 : 0;
                    const againstPercent =
                      totalVotes > 0 ? (prop.againstVotes / totalVotes) * 100 : 0;
                    const stateInfo = STATE_META[prop.state] || STATE_META[1];
                    const quorumTarget = prop.requiredQuorum || defaultRequiredQuorum;
                    const quorumMet = totalVotes > 0 && totalVotes >= quorumTarget;
                    const secondsLeft = prop.endTime - chainNow;
                    const effectiveVotes =
                      prop.userSnapshotVotes !== null ? prop.userSnapshotVotes : tokenBalance;
                    const canCastVote =
                      Boolean(account) &&
                      !isWrongNetwork &&
                      prop.state === 1 &&
                      secondsLeft > 0 &&
                      !prop.hasVoted &&
                      effectiveVotes > 0;

                    return (
                      <article key={prop.id} className="proposal-card">
                        <div className="proposal-head">
                          <div className="proposal-heading-group">
                            <span className="proposal-id">
                              Đề xuất #{String(prop.id).padStart(2, '0')}
                            </span>
                            <h3 className="proposal-title">{prop.title}</h3>
                          </div>

                          <span className={`status-badge status-badge--${stateInfo.slug}`}>
                            {stateInfo.label}
                          </span>
                        </div>

                        <div className="proposal-meta-grid">
                          <div className="meta-item">
                            <span className="meta-label">Khoản giải ngân</span>
                            <span className="meta-value num">{prop.amount} ETH</span>
                          </div>

                          <div className="meta-item">
                            <span className="meta-label">Ví thụ hưởng</span>
                            <span className="meta-value mono">
                              {shortAddress(prop.recipient)}
                              <button
                                type="button"
                                className="copy-inline"
                                onClick={() => copyText(prop.recipient, `rec-${prop.id}`)}
                              >
                                {copiedKey === `rec-${prop.id}` ? 'Đã sao chép' : 'Sao chép'}
                              </button>
                            </span>
                          </div>

                          <div className="meta-item">
                            <span className="meta-label">Chốt sổ Snapshot</span>
                            <span className="meta-value mono">
                              {prop.snapshotBlock !== null
                                ? `Block #${prop.snapshotBlock}`
                                : 'Đang đồng bộ'}
                            </span>
                          </div>

                          <div className="meta-item">
                            <span className="meta-label">Thời hạn biểu quyết</span>
                            <span className="meta-value num">
                              {prop.executed
                                ? 'Đã hoàn tất'
                                : prop.state === 1
                                  ? formatCountdown(secondsLeft)
                                  : 'Đã đóng biểu quyết'}
                            </span>
                          </div>
                        </div>

                        <div className="vote-ledger">
                          <div className="vote-numbers num">
                            <span className="vote-for-text">
                              Tán thành: {formatNumber(prop.forVotes, 2)} CGT ({forPercent.toFixed(1)}
                              %)
                            </span>
                            <span className="vote-against-text">
                              Phản đối: {formatNumber(prop.againstVotes, 2)} CGT (
                              {againstPercent.toFixed(1)}%)
                            </span>
                          </div>

                          <div
                            className="progress-track"
                            role="progressbar"
                            aria-label={`Tỷ lệ tán thành đề xuất ${prop.id}`}
                            aria-valuenow={Math.round(forPercent)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className="progress-for"
                              style={{ width: `${forPercent}%` }}
                            />
                            <div
                              className="progress-against"
                              style={{ width: `${againstPercent}%` }}
                            />
                          </div>

                          <div className="quorum-row num">
                            <span>
                              Tổng phiếu tham gia:{' '}
                              <strong>{formatNumber(totalVotes, 2)} CGT</strong>
                            </span>
                            <span
                              className={
                                quorumMet ? 'quorum-status--met' : 'quorum-status--pending'
                              }
                            >
                              Quorum yêu cầu: {formatNumber(quorumTarget, 0)} CGT (
                              {quorumPercentage}%) · {quorumMet ? 'Đạt Quorum' : 'Chưa đạt Quorum'}
                            </span>
                          </div>
                        </div>

                        <div className="proposal-footer">
                          <button
                            type="button"
                            className="text-link mono"
                            onClick={() => fetchIpfsDetail(prop.ipfsCid)}
                          >
                            Xem hồ sơ IPFS ({prop.ipfsCid.slice(0, 14)}...)
                          </button>

                          <div className="proposal-actions">
                            {prop.state === 1 && prop.hasVoted && (
                              <span className="outcome-note outcome-note--done">
                                Ví hiện tại đã bỏ phiếu cho đề xuất này
                              </span>
                            )}

                            {prop.state === 1 && !prop.hasVoted && (
                              <>
                                {account && effectiveVotes <= 0 && (
                                  <span className="outcome-note outcome-note--muted">
                                    Không có quyền biểu quyết tại snapshot block
                                  </span>
                                )}
                                <button
                                  type="button"
                                  className="btn btn--for btn--compact"
                                  onClick={() => handleVote(prop.id, 1)}
                                  disabled={loading || !canCastVote}
                                >
                                  Tán thành ({formatNumber(effectiveVotes, 0)} CGT)
                                </button>
                                <button
                                  type="button"
                                  className="btn btn--against btn--compact"
                                  onClick={() => handleVote(prop.id, 0)}
                                  disabled={loading || !canCastVote}
                                >
                                  Phản đối ({formatNumber(effectiveVotes, 0)} CGT)
                                </button>
                              </>
                            )}

                            {prop.state === 3 && !prop.executed && (
                              <button
                                type="button"
                                className="btn btn--primary btn--compact"
                                onClick={() => handleExecute(prop.id)}
                                disabled={loading || !account || isWrongNetwork}
                              >
                                Thực thi giải ngân
                              </button>
                            )}

                            {prop.executed && (
                              <span className="outcome-note outcome-note--done">
                                Đã giải ngân tự động từ quỹ Treasury
                              </span>
                            )}

                            {prop.state === 2 && (
                              <span className="outcome-note outcome-note--muted">
                                Đề xuất không đạt điều kiện thông qua
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: CREATE PROPOSAL */}
          {activeTab === 'propose' && (
            <section aria-labelledby="propose-heading">
              <div className="section-head">
                <div>
                  <h2 id="propose-heading" className="section-title">
                    Tạo đề xuất quản trị mới
                  </h2>
                  <p className="section-sub">
                    Hồ sơ chi tiết sẽ được lưu trữ lên IPFS trước khi ghi mã CID vào hợp đồng DAO.
                  </p>
                </div>
              </div>

              {account && !hasNFT && (
                <div className="banner banner--danger" role="alert">
                  <p className="banner-text">
                    Ràng buộc phân quyền: Ví hiện tại không sở hữu Thẻ thành viên Soulbound NFT
                    (ClubMembershipNFT). Bạn chỉ có quyền bỏ phiếu, không thể khởi tạo đề xuất giải
                    ngân.
                  </p>
                </div>
              )}

              <div className="form-layout">
                <form className="form-panel" onSubmit={handleCreateProposal} noValidate>
                  <div className="field">
                    <div className="field-head">
                      <label htmlFor="prop-title">Tiêu đề đề xuất</label>
                    </div>
                    <input
                      id="prop-title"
                      className="field-input"
                      type="text"
                      placeholder="Ví dụ: Mua sắm thiết bị kiểm thử ví lạnh cho phòng Lab"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      aria-invalid={Boolean(formErrors.title)}
                      aria-describedby={formErrors.title ? 'err-title' : undefined}
                    />
                    {formErrors.title && (
                      <p id="err-title" className="field-error">
                        {formErrors.title}
                      </p>
                    )}
                  </div>

                  <div className="field">
                    <div className="field-head">
                      <label htmlFor="prop-recipient">Địa chỉ ví thụ hưởng (Vendor)</label>
                      {contractsConfig.sampleAccounts?.vendor && (
                        <button
                          type="button"
                          className="field-helper-btn"
                          onClick={() => setFormRecipient(contractsConfig.sampleAccounts.vendor)}
                        >
                          Điền ví Vendor mẫu
                        </button>
                      )}
                    </div>
                    <input
                      id="prop-recipient"
                      className="field-input mono"
                      type="text"
                      placeholder="0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"
                      value={formRecipient}
                      onChange={(e) => setFormRecipient(e.target.value)}
                      aria-invalid={Boolean(formErrors.recipient)}
                      aria-describedby={formErrors.recipient ? 'err-recipient' : undefined}
                    />
                    {formErrors.recipient && (
                      <p id="err-recipient" className="field-error">
                        {formErrors.recipient}
                      </p>
                    )}
                  </div>

                  <div className="field">
                    <div className="field-head">
                      <label htmlFor="prop-amount">Số tiền giải ngân từ Treasury (ETH)</label>
                    </div>
                    <input
                      id="prop-amount"
                      className="field-input mono"
                      type="number"
                      min="0.001"
                      step="0.01"
                      placeholder="0.5"
                      value={formAmount}
                      onChange={(e) => setFormAmount(e.target.value)}
                      aria-invalid={Boolean(formErrors.amount)}
                      aria-describedby={formErrors.amount ? 'err-amount' : 'hint-amount'}
                    />
                    {formErrors.amount ? (
                      <p id="err-amount" className="field-error">
                        {formErrors.amount}
                      </p>
                    ) : (
                      <p id="hint-amount" className="field-hint num">
                        Số dư khả dụng trong Treasury hiện tại: {treasuryBalance} ETH.
                      </p>
                    )}
                  </div>

                  <div className="field">
                    <div className="field-head">
                      <label htmlFor="prop-desc">Nội dung kế hoạch và căn cứ tài chính</label>
                    </div>
                    <textarea
                      id="prop-desc"
                      className="field-textarea"
                      placeholder="Trình bày mục đích sử dụng, hạng mục chi phí, tiến độ triển khai và đơn vị cung cấp..."
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      aria-invalid={Boolean(formErrors.description)}
                      aria-describedby={formErrors.description ? 'err-desc' : undefined}
                    />
                    {formErrors.description && (
                      <p id="err-desc" className="field-error">
                        {formErrors.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn btn--primary"
                    style={{ width: '100%' }}
                    disabled={loading || !account || !hasNFT || isWrongNetwork}
                  >
                    {loading
                      ? 'Đang xử lý giao dịch...'
                      : 'Tải hồ sơ lên IPFS và gửi đề xuất on-chain'}
                  </button>

                  {formStatus && (
                    <p className="form-status" role="status">
                      {formStatus}
                    </p>
                  )}
                </form>

                <aside className="form-aside" aria-label="Quy tắc tạo đề xuất">
                  <h3>Điều kiện hợp lệ của đề xuất</h3>
                  <ul className="rules-list">
                    <li>
                      <strong>Định danh Soulbound NFT</strong>
                      Chỉ thành viên chính thức nắm giữ ClubMembershipNFT mới được gọi hàm propose().
                    </li>
                    <li>
                      <strong>Chốt sổ quyền biểu quyết</strong>
                      Hệ thống tự động ghi nhận snapshotBlock ngay khi đề xuất được tạo để chống
                      chuyển token bầu lặp.
                    </li>
                    <li>
                      <strong>Lưu trữ phi tập trung IPFS</strong>
                      Nội dung chi tiết lưu ngoài chuỗi nhằm tối ưu gas; hợp đồng chỉ lưu mã băm CID.
                    </li>
                    <li>
                      <strong>Tự động giải ngân</strong>
                      Sau khi hết thời hạn biểu quyết, đạt {quorumPercentage}% Quorum và Tán thành
                      lớn hơn Phản đối, bất kỳ ví nào cũng có thể gọi execute().
                    </li>
                  </ul>
                </aside>
              </div>
            </section>
          )}

          {/* TAB 3: MEMBERS, DELEGATION & ADMIN */}
          {activeTab === 'members' && (
            <section aria-labelledby="members-heading">
              <div className="section-head">
                <div>
                  <h2 id="members-heading" className="section-title">
                    Thành viên, ủy quyền biểu quyết và quản trị
                  </h2>
                  <p className="section-sub">
                    Quản lý ủy quyền phiếu ERC20Votes, danh sách hội viên Soulbound NFT và bảng cấp
                    quyền dành cho quản trị viên hợp đồng.
                  </p>
                </div>
              </div>

              <div className="members-stack">
                {/* CHỨC NĂNG 5: ỦY QUYỀN BIỂU QUYẾT (DELEGATE) */}
                <article className="paper-block">
                  <div className="block-head">
                    <div>
                      <h3>1. Ủy quyền biểu quyết (ERC20Votes Delegate)</h3>
                      <p className="block-sub">
                        Ủy quyền toàn bộ sức nặng phiếu CGT cho một đại diện khác bỏ phiếu hộ, hoặc
                        tự ủy quyền lại cho chính mình. Hiệu lực áp dụng từ các đề xuất tạo mới.
                      </p>
                    </div>
                  </div>

                  <div className="delegate-summary num">
                    <div className="meta-item">
                      <span className="meta-label">Số dư CGT đang giữ</span>
                      <span className="meta-value">{formatNumber(tokenBalance, 2)} CGT</span>
                    </div>
                    <div className="meta-item">
                      <span className="meta-label">Sức nặng phiếu hiện tại (getVotes)</span>
                      <span className="meta-value">{formatNumber(votingPower, 2)} CGT</span>
                    </div>
                    <div className="meta-item">
                      <span className="meta-label">Đang ủy quyền cho</span>
                      <span className="meta-value mono">
                        {!account
                          ? 'Chưa kết nối ví'
                          : !currentDelegate || currentDelegate === ethers.ZeroAddress
                            ? 'Chưa ủy quyền'
                            : currentDelegate.toLowerCase() === account.toLowerCase()
                              ? `Chính mình (${shortAddress(account)})`
                              : shortAddress(currentDelegate)}
                      </span>
                    </div>
                  </div>

                  <form className="inline-form" onSubmit={handleDelegateVotes} noValidate>
                    <div className="field" style={{ marginBottom: 0, flex: 1 }}>
                      <div className="field-head">
                        <label htmlFor="delegate-target">Địa chỉ ví nhận ủy quyền</label>
                        <div className="preset-row">
                          {account && (
                            <button
                              type="button"
                              className="field-helper-btn"
                              onClick={() => {
                                setDelegateTarget(account);
                                setDelegateError('');
                              }}
                            >
                              Tự ủy quyền cho mình
                            </button>
                          )}
                          {contractsConfig.sampleAccounts?.voter1 && (
                            <button
                              type="button"
                              className="field-helper-btn"
                              onClick={() => {
                                setDelegateTarget(contractsConfig.sampleAccounts.voter1);
                                setDelegateError('');
                              }}
                            >
                              Chọn Voter 1
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="inline-input-row">
                        <input
                          id="delegate-target"
                          className="field-input mono"
                          type="text"
                          placeholder="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
                          value={delegateTarget}
                          onChange={(e) => {
                            setDelegateTarget(e.target.value);
                            setDelegateError('');
                          }}
                          aria-invalid={Boolean(delegateError)}
                          disabled={loading || !account}
                        />
                        <button
                          type="submit"
                          className="btn btn--ink"
                          disabled={loading || !account || isWrongNetwork}
                        >
                          {loading ? 'Đang ký...' : 'Cập nhật ủy quyền'}
                        </button>
                      </div>
                      {delegateError && <p className="field-error">{delegateError}</p>}
                    </div>
                  </form>
                </article>

                {/* DANH SÁCH HỘI VIÊN SOULBOUND NFT */}
                <article className="paper-block">
                  <div className="block-head">
                    <div>
                      <h3>2. Danh sách hội viên Soulbound NFT ({nftMembers.length})</h3>
                      <p className="block-sub">
                        Các ví dưới đây đang sở hữu thẻ ClubMembershipNFT không thể chuyển nhượng và
                        có quyền khởi tạo đề xuất chi quỹ.
                      </p>
                    </div>
                  </div>

                  {nftMembers.length === 0 ? (
                    <p className="section-sub">
                      Chưa có hội viên NFT nào (hoặc hãy kết nối ví ở mạng Hardhat Local 31337 để
                      tải danh sách).
                    </p>
                  ) : (
                    <div className="table-wrap">
                      <table className="activity-table">
                        <thead>
                          <tr>
                            <th>Mã thẻ</th>
                            <th>Địa chỉ hội viên</th>
                            <th>Vai trò / Ban</th>
                            <th>Chế độ thẻ</th>
                            {isNftAdmin && <th>Thao tác quản trị</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {nftMembers.map((m) => (
                            <tr key={m.tokenId}>
                              <td className="mono">#{String(m.tokenId).padStart(2, '0')}</td>
                              <td className="mono">
                                <div className="activity-tx">
                                  <span>{shortAddress(m.address)}</span>
                                  <button
                                    type="button"
                                    className="copy-inline"
                                    onClick={() => copyText(m.address, `nft-${m.tokenId}`)}
                                  >
                                    {copiedKey === `nft-${m.tokenId}` ? 'Đã sao chép' : 'Sao chép'}
                                  </button>
                                </div>
                              </td>
                              <td>{m.role}</td>
                              <td>
                                <span className="status-badge status-badge--active">
                                  Soulbound
                                </span>
                              </td>
                              {isNftAdmin && (
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn--against btn--compact"
                                    onClick={() => handleRevokeMemberNFT(m.tokenId, m.address)}
                                    disabled={loading}
                                  >
                                    Thu hồi thẻ
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>

                {/* CHỨC NĂNG 4: BẢNG QUẢN TRỊ ADMIN (MINT NFT & MINT CGT) */}
                <article className="paper-block">
                  <div className="block-head">
                    <div>
                      <h3>3. Bảng quản trị thành viên và token (Chỉ dành cho Owner)</h3>
                      <p className="block-sub">
                        Cấp thẻ Soulbound NFT cho thành viên mới gia nhập và phát hành thêm Token
                        quản trị CGT ghi nhận đóng góp.
                      </p>
                    </div>
                  </div>

                  {!isNftAdmin && !isTokenAdmin ? (
                    <div className="banner" style={{ marginBottom: 0 }}>
                      <p className="banner-text">
                        Ví hiện tại không phải quản trị viên hợp đồng. Hãy chuyển MetaMask sang ví
                        Deployer (Owner:{' '}
                        <span className="mono">
                          {nftOwner ? shortAddress(nftOwner) : '0xf39F...2266'}
                        </span>
                        ) để cấp/thu hồi Thẻ NFT và phát hành thêm CGT.
                      </p>
                    </div>
                  ) : (
                    <div className="admin-grid">
                      {/* Form cấp NFT */}
                      <form
                        className="admin-subcard"
                        onSubmit={handleMintMemberNFT}
                        noValidate
                      >
                        <h4>Cấp Thẻ hội viên Soulbound NFT</h4>
                        <div className="field">
                          <div className="field-head">
                            <label htmlFor="mint-nft-to">Địa chỉ ví thành viên</label>
                            {contractsConfig.sampleAccounts?.voter1 && (
                              <button
                                type="button"
                                className="field-helper-btn"
                                onClick={() => {
                                  setMintNftTo(contractsConfig.sampleAccounts.voter1);
                                  setMintNftError('');
                                }}
                              >
                                Điền ví Voter 1
                              </button>
                            )}
                          </div>
                          <input
                            id="mint-nft-to"
                            className="field-input mono"
                            type="text"
                            placeholder="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
                            value={mintNftTo}
                            onChange={(e) => {
                              setMintNftTo(e.target.value);
                              setMintNftError('');
                            }}
                            disabled={loading}
                          />
                        </div>

                        <div className="field">
                          <div className="field-head">
                            <label htmlFor="mint-nft-role">Vai trò / Ban chuyên môn</label>
                          </div>
                          <input
                            id="mint-nft-role"
                            className="field-input"
                            type="text"
                            placeholder="Ví dụ: Ban Chuyên Môn Blockchain"
                            value={mintNftRole}
                            onChange={(e) => {
                              setMintNftRole(e.target.value);
                              setMintNftError('');
                            }}
                            disabled={loading}
                          />
                        </div>

                        {mintNftError && (
                          <p className="field-error" style={{ marginBottom: '12px' }}>
                            {mintNftError}
                          </p>
                        )}

                        <button
                          type="submit"
                          className="btn btn--primary btn--compact"
                          disabled={loading || !isNftAdmin}
                        >
                          {loading ? 'Đang xử lý...' : 'Cấp thẻ Soulbound NFT'}
                        </button>
                      </form>

                      {/* Form phát hành Token CGT */}
                      <form
                        className="admin-subcard"
                        onSubmit={handleMintGovToken}
                        noValidate
                      >
                        <h4>Phát hành Token quản trị (CGT)</h4>
                        <div className="field">
                          <div className="field-head">
                            <label htmlFor="mint-tok-to">Địa chỉ ví nhận CGT</label>
                            {contractsConfig.sampleAccounts?.voter2 && (
                              <button
                                type="button"
                                className="field-helper-btn"
                                onClick={() => {
                                  setMintTokenTo(contractsConfig.sampleAccounts.voter2);
                                  setMintTokenError('');
                                }}
                              >
                                Điền ví Voter 2
                              </button>
                            )}
                          </div>
                          <input
                            id="mint-tok-to"
                            className="field-input mono"
                            type="text"
                            placeholder="0x90F79bf6EB2c4f870365E785982E1f101E93b906"
                            value={mintTokenTo}
                            onChange={(e) => {
                              setMintTokenTo(e.target.value);
                              setMintTokenError('');
                            }}
                            disabled={loading}
                          />
                        </div>

                        <div className="field">
                          <div className="field-head">
                            <label htmlFor="mint-tok-amt">Số lượng CGT cấp thêm</label>
                          </div>
                          <input
                            id="mint-tok-amt"
                            className="field-input mono"
                            type="number"
                            min="1"
                            step="100"
                            placeholder="500"
                            value={mintTokenAmount}
                            onChange={(e) => {
                              setMintTokenAmount(e.target.value);
                              setMintTokenError('');
                            }}
                            disabled={loading}
                          />
                        </div>

                        <div className="field">
                          <div className="field-head">
                            <label htmlFor="mint-tok-reason">Lý do thưởng</label>
                          </div>
                          <input
                            id="mint-tok-reason"
                            className="field-input"
                            type="text"
                            placeholder="Ví dụ: Đóng góp tổ chức workshop"
                            value={mintTokenReason}
                            onChange={(e) => setMintTokenReason(e.target.value)}
                            disabled={loading}
                          />
                        </div>

                        {mintTokenError && (
                          <p className="field-error" style={{ marginBottom: '12px' }}>
                            {mintTokenError}
                          </p>
                        )}

                        <button
                          type="submit"
                          className="btn btn--ink btn--compact"
                          disabled={loading || !isTokenAdmin}
                        >
                          {loading ? 'Đang xử lý...' : 'Phát hành Token CGT'}
                        </button>
                      </form>
                    </div>
                  )}
                </article>
              </div>
            </section>
          )}

          {/* TAB 4: ON-CHAIN ACTIVITY HISTORY */}
          {activeTab === 'history' && (
            <section aria-labelledby="history-heading">
              <div className="section-head">
                <div>
                  <h2 id="history-heading" className="section-title">
                    Nhật ký minh bạch on-chain
                  </h2>
                  <p className="section-sub">
                    Toàn bộ lịch sử nạp quỹ, tạo đề xuất, biểu quyết và giải ngân được đọc trực
                    tiếp từ sự kiện hợp đồng thông minh ClubDAO.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={handleManualRefresh}
                  disabled={loading || refreshing}
                >
                  {refreshing ? 'Đang tải...' : 'Cập nhật nhật ký'}
                </button>
              </div>

              <div className="filter-bar" role="group" aria-label="Lọc lịch sử theo loại sự kiện">
                {ACTIVITY_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`filter-btn ${activityFilter === f.id ? 'filter-btn--active' : ''}`}
                    aria-pressed={activityFilter === f.id}
                    onClick={() => setActivityFilter(f.id)}
                  >
                    <span>{f.label}</span>
                    <span className="filter-count num">{activityCounts[f.id] ?? 0}</span>
                  </button>
                ))}
              </div>

              {!account ? (
                <div className="empty-state">
                  <h3>Chưa kết nối ví MetaMask</h3>
                  <p>
                    Kết nối ví MetaMask ở mạng Hardhat Local (31337) để truy vấn trực tiếp nhật ký
                    sự kiện on-chain từ Blockchain.
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={connectWallet}
                    disabled={loading}
                  >
                    Kết nối ví ngay
                  </button>
                </div>
              ) : filteredActivities.length === 0 ? (
                <div className="empty-state">
                  <h3>
                    {activities.length === 0
                      ? 'Chưa có sự kiện nào được ghi nhận'
                      : `Không có sự kiện nào thuộc mục “${currentActivityFilterLabel}”`}
                  </h3>
                  <p>
                    Mọi giao dịch nạp ETH, tạo đề xuất, bỏ phiếu và giải ngân sẽ xuất hiện công
                    khai tại đây ngay sau khi xác nhận khối.
                  </p>
                  {activityFilter !== 'all' && (
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => setActivityFilter('all')}
                    >
                      Xem tất cả sự kiện
                    </button>
                  )}
                </div>
              ) : (
                <div className="activity-panel">
                  <div className="table-wrap">
                    <table className="activity-table">
                      <thead>
                        <tr>
                          <th>Sự kiện</th>
                          <th>Nội dung giao dịch</th>
                          <th>Khối và thời gian</th>
                          <th>Mã giao dịch (TxHash)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredActivities.map((ev) => (
                          <tr key={ev.key}>
                            <td>
                              <span className={`status-badge status-badge--${ev.badgeSlug}`}>
                                {ev.badgeLabel}
                              </span>
                            </td>
                            <td>
                              <div className="activity-summary">{ev.summary}</div>
                              <div className="activity-detail mono">{ev.detail}</div>
                            </td>
                            <td className="num">
                              <div className="mono activity-block">Block #{ev.blockNumber}</div>
                              <div className="activity-time">
                                {formatTimestamp(ev.timestamp)}
                              </div>
                            </td>
                            <td className="mono">
                              <div className="activity-tx">
                                <span>{shortAddress(ev.txHash)}</span>
                                <button
                                  type="button"
                                  className="copy-inline"
                                  onClick={() => copyText(ev.txHash, `tx-${ev.key}`)}
                                >
                                  {copiedKey === `tx-${ev.key}` ? 'Đã sao chép' : 'Sao chép'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: IPFS DOCUMENTS */}
          {activeTab === 'ipfs' && (
            <section aria-labelledby="ipfs-heading">
              <div className="section-head">
                <div>
                  <h2 id="ipfs-heading" className="section-title">
                    Kho tài liệu quản trị lưu trữ IPFS
                  </h2>
                  <p className="section-sub">
                    Hiến pháp DAO, báo cáo dự toán và hồ sơ đề xuất được lưu off-chain và truy xuất
                    theo mã định danh nội dung CID.
                  </p>
                </div>
              </div>

              <div className="doc-grid">
                {IPFS_LIBRARY.map((doc) => (
                  <article key={doc.cid} className="doc-card">
                    <div>
                      <p className="doc-category">{doc.category}</p>
                      <h3 className="doc-title">{doc.title}</h3>
                      <p className="doc-desc">{doc.description}</p>
                    </div>
                    <div>
                      <p className="doc-cid">CID: {doc.cid}</p>
                      <button
                        type="button"
                        className="btn btn--secondary btn--compact"
                        onClick={() => fetchIpfsDetail(doc.cid)}
                      >
                        Mở tài liệu
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* TAB 4: ACADEMIC PAPER REVIEW */}
          {activeTab === 'paper' && (
            <section aria-labelledby="paper-heading">
              <div className="section-head">
                <div>
                  <h2 id="paper-heading" className="section-title">
                    Cơ sở lý thuyết: Hệ sinh thái và tính tự trị của DAO
                  </h2>
                  <p className="section-sub">
                    Tổng hợp từ nghiên cứu Mapping out the DAO Ecosystem và Assessing DAO Autonomy
                    (Vilma Mattila et al., 5ire, 2022).
                  </p>
                </div>
              </div>

              <div className="paper-stack">
                <article className="paper-block">
                  <h3>1. Giải quyết bài toán Principal-Agent Problem</h3>
                  <p className="paper-prose">
                    Trong tổ chức truyền thống, xung đột lợi ích phát sinh giữa người sở hữu nguồn
                    lực (Principal) và người đại diện điều hành (Agent) do bất cân xứng thông tin và
                    quyền kiểm soát ngân quỹ tập trung. Mô hình DAO thay thế cơ chế ủy thác niềm tin
                    bằng quy tắc thực thi xác định trên Blockchain.
                  </p>

                  <div className="paper-points">
                    <div className="paper-point">
                      <h4>Ngân quỹ on-chain (Treasury)</h4>
                      <p>
                        Toàn bộ tài sản nằm trong Smart Contract ClubDAO thay vì tài khoản cá nhân;
                        không quản trị viên nào có thể rút tiền ngoài luồng biểu quyết.
                      </p>
                    </div>
                    <div className="paper-point">
                      <h4>Biểu quyết có trọng số theo Snapshot</h4>
                      <p>
                        Mỗi ClubGovToken tương ứng 1 phiếu bầu và được chốt tại block tạo đề xuất
                        bằng chuẩn ERC20Votes nhằm chống chuyển token để gian lận phiếu.
                      </p>
                    </div>
                    <div className="paper-point">
                      <h4>Thực thi theo nguyên tắc Code is Law</h4>
                      <p>
                        Khi hết hạn biểu quyết, đạt đủ Quorum và đa số tán thành, hàm execute() tự
                        chuyển ETH trực tiếp tới ví Vendor mà không cần khâu phê duyệt trung gian.
                      </p>
                    </div>
                  </div>
                </article>

                <article className="paper-block">
                  <h3>2. So sánh mô hình DAO và Tổ chức truyền thống</h3>
                  <div className="table-wrap">
                    <table className="comparison-table">
                      <thead>
                        <tr>
                          <th>Tiêu chí</th>
                          <th>Mô hình DAO (Hệ thống UIT DAO)</th>
                          <th>Tổ chức truyền thống</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Cơ cấu tổ chức</td>
                          <td>Phẳng, phân quyền biểu quyết trực tiếp tới cộng đồng nắm giữ token.</td>
                          <td>Phân tầng thứ bậc, quyền quyết định tập trung ở ban điều hành.</td>
                        </tr>
                        <tr>
                          <td>Cơ chế ra quyết định</td>
                          <td>Đề xuất công khai và bỏ phiếu on-chain theo quy chế Quorum cố định.</td>
                          <td>Biểu quyết nội bộ kín hoặc do cá nhân lãnh đạo phê duyệt.</td>
                        </tr>
                        <tr>
                          <td>Kiểm phiếu và thực thi</td>
                          <td>
                            Kiểm phiếu tự động theo thời gian thực và tự giải ngân bằng Smart
                            Contract.
                          </td>
                          <td>Kiểm phiếu thủ công, phụ thuộc trung gian và dễ bị trì hoãn.</td>
                        </tr>
                        <tr>
                          <td>Minh bạch tài chính</td>
                          <td>
                            Mọi giao dịch, số phiếu và tài liệu IPFS công khai, kiểm chứng độc lập
                            100%.
                          </td>
                          <td>Báo cáo nội bộ định kỳ, thành viên khó kiểm chứng trực tiếp.</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </article>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* INVERTED DARK CLOSING FOOTER */}
      <footer className="site-footer">
        <div className="wrap footer-inner">
          <div className="footer-brand">
            <BrandMark size={26} inverted />
            <span>UIT Student Club DAO · IS355.R11</span>
          </div>
          <div className="footer-meta">
            <span>DAO: {shortAddress(contractsConfig.ClubDAO)}</span>
            <span>Token: {shortAddress(contractsConfig.ClubGovToken)}</span>
            <span>NFT: {shortAddress(contractsConfig.ClubMembershipNFT)}</span>
          </div>
        </div>
      </footer>

      {/* DEPOSIT TREASURY MODAL */}
      {depositModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-deposit-title"
          onClick={closeDepositModal}
        >
          <div className="modal-dialog modal-dialog--compact" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 id="modal-deposit-title" className="modal-title">
                  Nạp ETH vào Quỹ Treasury
                </h3>
                <p className="modal-cid">Hợp đồng ClubDAO: {contractsConfig.ClubDAO}</p>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                onClick={closeDepositModal}
                disabled={loading}
              >
                Đóng
              </button>
            </div>

            <form onSubmit={handleDepositTreasury} noValidate>
              <div className="deposit-summary num">
                <div>
                  <span className="meta-label">Quỹ Treasury hiện tại</span>
                  <strong>{treasuryBalance} ETH</strong>
                </div>
                <div>
                  <span className="meta-label">Số dư ví của bạn</span>
                  <strong>{account ? `${ethBalance} ETH` : 'Chưa kết nối ví'}</strong>
                </div>
              </div>

              <div className="field">
                <div className="field-head">
                  <label htmlFor="deposit-eth-input">Số lượng ETH muốn đóng góp</label>
                  <div className="preset-row">
                    {['0.5', '1', '2'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`preset-btn ${depositAmount === preset ? 'preset-btn--active' : ''}`}
                        onClick={() => {
                          setDepositAmount(preset);
                          setDepositError('');
                        }}
                        disabled={loading}
                      >
                        {preset} ETH
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="deposit-eth-input"
                  className="field-input mono"
                  type="number"
                  min="0.001"
                  step="0.1"
                  placeholder="1.0"
                  value={depositAmount}
                  onChange={(e) => {
                    setDepositAmount(e.target.value);
                    setDepositError('');
                  }}
                  aria-invalid={Boolean(depositError)}
                  aria-describedby={depositError ? 'err-deposit' : 'hint-deposit'}
                  disabled={loading}
                />
                {depositError ? (
                  <p id="err-deposit" className="field-error">
                    {depositError}
                  </p>
                ) : (
                  <p id="hint-deposit" className="field-hint">
                    ETH gửi trực tiếp vào hàm receive() của hợp đồng ClubDAO và được ghi nhận công
                    khai qua sự kiện TreasuryDeposited.
                  </p>
                )}
              </div>

              {depositStatus && (
                <p className="form-status" role="status" style={{ marginBottom: '16px' }}>
                  {depositStatus}
                </p>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn--secondary btn--compact"
                  onClick={closeDepositModal}
                  disabled={loading}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn--primary btn--compact"
                  disabled={loading || !account || isWrongNetwork}
                >
                  {loading ? 'Đang gửi giao dịch...' : 'Xác nhận nạp quỹ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IPFS DOCUMENT MODAL */}
      {ipfsModalOpen && selectedIpfsData && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-ipfs-title"
          onClick={closeIpfsModal}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 id="modal-ipfs-title" className="modal-title">
                  Tài liệu trích xuất từ IPFS
                </h3>
                <p className="modal-cid">CID: {selectedIpfsData.cid}</p>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                onClick={closeIpfsModal}
              >
                Đóng
              </button>
            </div>

            <pre className="modal-code">
              {loadingIpfs
                ? 'Đang tải nội dung tài liệu từ IPFS...'
                : formatIpfsContent(selectedIpfsData)}
            </pre>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                onClick={() => copyText(selectedIpfsData.cid, 'modal-cid')}
              >
                {copiedKey === 'modal-cid' ? 'Đã sao chép CID' : 'Sao chép CID'}
              </button>
              <button
                type="button"
                className="btn btn--ink btn--compact"
                onClick={closeIpfsModal}
              >
                Đóng cửa sổ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
