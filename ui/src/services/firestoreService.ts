import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { compareAuctionsByUrgency, INITIAL_AUCTIONS } from '../data/auctions';
import { createInitialThreads, INITIAL_VENDORS } from '../data/contacts';
import { PROCUREMENT_TEAM } from '../data/procurementTeam';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuctionBid,
  AuctionDiscussionMessage,
  AuctionHistoryItem,
  AuctionStatus,
  AuctionVendorItem,
  DirectThread,
  InvitedVendorStatus,
  ProcurementMember,
  ReverseAuction,
  SimulationRole,
  ThreadMessage,
  VendorContact,
} from '../types/chat';
import { generateUniqueAvatar } from '../utils/avatarGenerator';

export const CURRENT_SEED_VERSION = 1;

export interface UserWorkspaceDoc {
  uid: string;
  displayName: string;
  photoUrl: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  procurementDeskMuted: boolean;
  procurementDeskFav: boolean;
  seededVersion: number;
}

export interface AuctionDetailsPayload {
  bids: AuctionBid[];
  history: AuctionHistoryItem[];
  vendors: AuctionVendorItem[];
  discussions: AuctionDiscussionMessage[];
  bidDocIdsByVendor: Record<string, string>;
  vendorDocIdsByName: Record<string, string>;
}

function sanitizeIdPart(raw: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').replace(/_+/g, '_');
  const trimmed = cleaned.replace(/^_+|_+$/g, '') || 'item';
  return trimmed.slice(0, maxLen);
}

export function scopedDocId(uid: string, rawId: string): string {
  return `${sanitizeIdPart(uid, 60)}_${sanitizeIdPart(rawId, 64)}`;
}

function hashStableId(prefix: string, input: string): string {
  let h1 = 2166136261;
  let h2 = 1315423911;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = ((h2 << 5) + ch + (h2 >>> 2)) >>> 0;
  }
  return `${prefix}_${h1.toString(36)}_${h2.toString(36)}`;
}

function clampStr(val: string | undefined, maxLen: number, fallback = ''): string {
  const v = (val ?? fallback).trim();
  if (!v) return fallback.slice(0, maxLen);
  return v.slice(0, maxLen);
}

function formatClockWIB(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

function formatRupiah(amount: number): string {
  return 'Rp ' + amount.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

class BatchQueue {
  private batches: WriteBatch[] = [];
  private currentBatch: WriteBatch = writeBatch(db);
  private currentCount = 0;
  private readonly maxPerBatch = 400;

  ensureRoom(neededOps: number) {
    if (this.currentCount > 0 && this.currentCount + neededOps > this.maxPerBatch) {
      this.batches.push(this.currentBatch);
      this.currentBatch = writeBatch(db);
      this.currentCount = 0;
    }
  }

  set(ref: ReturnType<typeof doc>, data: Record<string, unknown>) {
    this.ensureRoom(1);
    this.currentBatch.set(ref, data);
    this.currentCount += 1;
  }

  async commitAll(onProgress?: (pct: number) => void, pathLabel = 'seed') {
    if (this.currentCount > 0) {
      this.batches.push(this.currentBatch);
      this.currentCount = 0;
    }
    const total = this.batches.length;
    for (let i = 0; i < total; i++) {
      try {
        await this.batches[i].commit();
        onProgress?.(Math.round(((i + 1) / total) * 100));
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, pathLabel);
      }
    }
  }
}

export async function ensureUserAndWorkspaceSeeded(
  user: User,
  preferredRole?: {
    role: SimulationRole;
    vendorId?: string;
    procurementId?: string;
  },
  onSeedProgress?: (pct: number, label: string) => void
): Promise<UserWorkspaceDoc> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }

  const displayName = clampStr(
    user.displayName || user.email?.split('@')[0],
    120,
    'Pengguna Portal'
  );
  const photoUrl = (user.photoURL ?? '').slice(0, 500);
  const email = clampStr(user.email ?? 'user@sicepat.com', 160, 'user@sicepat.com');

  if (!userSnap.exists()) {
    const initialProfile: UserWorkspaceDoc = {
      uid: user.uid,
      displayName,
      photoUrl,
      simulationRole: preferredRole?.role ?? 'vendor',
      activeVendorId: sanitizeIdPart(preferredRole?.vendorId ?? INITIAL_VENDORS[0].id, 64),
      activeProcurementId: sanitizeIdPart(
        preferredRole?.procurementId ?? PROCUREMENT_TEAM[0].id,
        64
      ),
      procurementDeskMuted: false,
      procurementDeskFav: true,
      seededVersion: 0,
    };

    try {
      const initBatch = writeBatch(db);
      initBatch.set(userRef, {
        ...initialProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      initBatch.set(privateRef, {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await initBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
    }

    await seedAllPortalData(user.uid, onSeedProgress);
    return { ...initialProfile, seededVersion: CURRENT_SEED_VERSION };
  }

  const existingData = userSnap.data() as UserWorkspaceDoc;

  // Apply preferred role from Login page if provided
  if (preferredRole) {
    try {
      const patchBatch = writeBatch(db);
      patchBatch.update(userRef, {
        simulationRole: preferredRole.role,
        activeVendorId: sanitizeIdPart(
          preferredRole.vendorId ?? existingData.activeVendorId,
          64
        ),
        activeProcurementId: sanitizeIdPart(
          preferredRole.procurementId ?? existingData.activeProcurementId,
          64
        ),
        displayName,
        photoUrl,
        updatedAt: serverTimestamp(),
      });
      await patchBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  }

  if ((existingData.seededVersion ?? 0) < CURRENT_SEED_VERSION) {
    await seedAllPortalData(user.uid, onSeedProgress);
  }

  return {
    ...existingData,
    simulationRole: preferredRole?.role ?? existingData.simulationRole,
    activeVendorId: preferredRole?.vendorId ?? existingData.activeVendorId,
    activeProcurementId: preferredRole?.procurementId ?? existingData.activeProcurementId,
    seededVersion: CURRENT_SEED_VERSION,
  };
}

async function seedAllPortalData(
  uid: string,
  onProgress?: (pct: number, label: string) => void
) {
  const queue = new BatchQueue();

  onProgress?.(5, 'Menyiapkan 11 PIC Procurement & 1.000 Vendor...');

  // 1. Seed 11 Procurement Team Members
  for (let idx = 0; idx < PROCUREMENT_TEAM.length; idx++) {
    const m = PROCUREMENT_TEAM[idx];
    const ref = doc(db, 'procurementMembers', scopedDocId(uid, m.id));
    queue.set(ref, {
      id: m.id,
      ownerId: uid,
      initials: clampStr(m.initials, 8, 'PR'),
      avatarSeedIndex: m.avatarSeedIndex ?? 1101 + idx,
      avatarIsFemale: Boolean(m.avatarIsFemale),
      name: clampStr(m.name, 120, 'Procurement PIC'),
      title: clampStr(m.title, 120, 'Staff'),
      section: m.section,
      isLead: Boolean(m.isLead),
      email: clampStr(m.email, 160, 'eproc@sicepat.com'),
      phone: clampStr(m.phone, 40, '+62 21-5020-0050'),
      colorClass: clampStr(m.colorClass, 80, 'bg-[#f8d7da] text-[#b02a37]'),
      online: Boolean(m.online),
      muted: Boolean(m.muted),
      fav: Boolean(m.fav),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Seed 1,000 Vendors
  for (let idx = 0; idx < INITIAL_VENDORS.length; idx++) {
    const v = INITIAL_VENDORS[idx];
    const ref = doc(db, 'vendors', scopedDocId(uid, v.id));
    const boundedDefaultMessages = v.defaultMessages.slice(0, 10).map((msg) => ({
      sender: msg.sender,
      senderName: clampStr(msg.senderName, 120, v.name),
      senderRoleLabel: clampStr(msg.senderRoleLabel, 120, v.company),
      text: clampStr(msg.text, 4000, '-'),
      time: clampStr(msg.time, 40, '09.00'),
    }));

    queue.set(ref, {
      id: v.id,
      ownerId: uid,
      initials: clampStr(v.initials, 8, 'VN'),
      avatarSeedIndex: v.avatarSeedIndex ?? idx,
      avatarIsFemale: Boolean(v.avatarIsFemale),
      name: clampStr(v.name, 120, 'Vendor'),
      company: clampStr(v.company, 160, 'PT Vendor'),
      email: clampStr(v.email, 160, 'vendor@example.co.id'),
      phone: clampStr(v.phone, 40, '+62 812-0000-0000'),
      colorClass: clampStr(v.colorClass, 80, 'bg-[#f8d7da] text-[#b02a37]'),
      online: Boolean(v.online),
      muted: Boolean(v.muted),
      fav: Boolean(v.fav),
      baseTime: clampStr(v.baseTime, 40, '09.00'),
      baseUnread: Math.max(0, Math.floor(v.baseUnread)),
      basePreview: clampStr(v.basePreview, 500, ''),
      assignedProcurementId: sanitizeIdPart(v.assignedProcurementId, 64),
      defaultMessages: boundedDefaultMessages,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Seed 15 Initial Active Live Chat Threads + Messages (atomic per thread)
  const initialThreads = createInitialThreads(INITIAL_VENDORS);
  for (const [vendorId, thread] of Object.entries(initialThreads)) {
    const threadDocId = scopedDocId(uid, vendorId);
    const threadRef = doc(db, 'threads', threadDocId);
    const msgs = thread.messages;
    const lastMsg = msgs[msgs.length - 1];
    const neededOps = 1 + msgs.length;
    queue.ensureRoom(neededOps);

    queue.set(threadRef, {
      vendorId,
      ownerId: uid,
      lastTime: clampStr(thread.lastTime, 40, 'Baru saja'),
      lastPreview: clampStr(lastMsg?.text ?? '', 500, ''),
      lastSender: lastMsg?.sender ?? 'none',
      lastSenderName: clampStr(lastMsg?.senderName ?? '', 120, ''),
      unreadForVendor: Math.max(0, Math.floor(thread.unreadForVendor)),
      unreadForProcurement: Math.max(0, Math.floor(thread.unreadForProcurement)),
      messageCount: msgs.length,
      updatedAtMs: Math.max(0, Math.floor(thread.updatedAt)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (let mIdx = 0; mIdx < msgs.length; mIdx++) {
      const m = msgs[mIdx];
      const msgRef = doc(db, 'threads', threadDocId, 'messages', `msg_${mIdx}`);
      queue.set(msgRef, {
        ownerId: uid,
        vendorId,
        sender: m.sender,
        senderName: clampStr(m.senderName, 120, 'Pengguna'),
        senderRoleLabel: clampStr(m.senderRoleLabel, 120, ''),
        text: clampStr(m.text, 4000, '-'),
        time: clampStr(m.time, 40, '09.00'),
        seq: mIdx,
        createdAt: serverTimestamp(),
      });
    }
  }

  // 4. Seed All 200 Submit Penawarans + Bids + History + Invited Vendors + Discussions
  for (let aIdx = 0; aIdx < INITIAL_AUCTIONS.length; aIdx++) {
    const a = INITIAL_AUCTIONS[aIdx];
    const auctionDocId = scopedDocId(uid, a.id);
    const auctionRef = doc(db, 'auctions', auctionDocId);

    const neededOps =
      1 + a.bids.length + a.history.length + a.vendors.length + a.discussions.length;
    queue.ensureRoom(neededOps);

    queue.set(auctionRef, {
      id: sanitizeIdPart(a.id, 64),
      ownerId: uid,
      rfq: clampStr(a.rfq, 40, 'RFQ v1'),
      title: clampStr(a.title, 240, 'Submit Penawaran'),
      status: a.status,
      secondsLeft: Math.max(0, Math.floor(a.secondsLeft)),
      deadline: clampStr(a.deadline, 120, '-'),
      rule: clampStr(a.rule, 300, '-'),
      spec: clampStr(a.spec, 1000, '-'),
      qty: clampStr(a.qty, 80, '1 Unit'),
      address: clampStr(a.address, 500, '-'),
      bidCount: a.bids.length,
      vendorCount: a.vendors.length,
      historyCount: a.history.length,
      discussionCount: a.discussions.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (let bIdx = 0; bIdx < a.bids.length; bIdx++) {
      const b = a.bids[bIdx];
      const bidDocId = hashStableId('bid', b.vendor);
      const bidRef = doc(db, 'auctions', auctionDocId, 'bids', bidDocId);
      queue.set(bidRef, {
        ownerId: uid,
        auctionId: sanitizeIdPart(a.id, 64),
        rank: Math.max(1, Math.floor(b.rank)),
        vendor: clampStr(b.vendor, 240, 'Vendor'),
        excl: clampStr(b.excl, 60, 'Rp 0'),
        exclNumeric: Math.max(1000, Number(b.exclNumeric) || 1000),
        ppn: clampStr(b.ppn, 60, 'Rp 0'),
        incl: clampStr(b.incl, 60, 'Rp 0'),
        count: Math.max(1, Math.floor(b.count)),
        time: clampStr(b.time, 60, '-'),
        file: clampStr(b.file, 240, 'Penawaran.pdf'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (let hIdx = 0; hIdx < a.history.length; hIdx++) {
      const h = a.history[hIdx];
      const histRef = doc(db, 'auctions', auctionDocId, 'history', `hist_${hIdx}`);
      queue.set(histRef, {
        ownerId: uid,
        auctionId: sanitizeIdPart(a.id, 64),
        time: clampStr(h.time, 60, '-'),
        text: clampStr(h.text, 500, '-'),
        actor: clampStr(h.actor, 240, 'Sistem'),
        highlight: Boolean(h.highlight),
        seq: a.history.length - hIdx,
        createdAt: serverTimestamp(),
      });
    }

    for (let vIdx = 0; vIdx < a.vendors.length; vIdx++) {
      const v = a.vendors[vIdx];
      const ivDocId = hashStableId('iv', `${vIdx}_${v.name}`);
      const ivRef = doc(db, 'auctions', auctionDocId, 'invitedVendors', ivDocId);
      queue.set(ivRef, {
        ownerId: uid,
        auctionId: sanitizeIdPart(a.id, 64),
        name: clampStr(v.name, 240, 'Vendor'),
        status: v.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (let dIdx = 0; dIdx < a.discussions.length; dIdx++) {
      const d = a.discussions[dIdx];
      const discId = sanitizeIdPart(d.id, 80);
      const discRef = doc(db, 'auctions', auctionDocId, 'discussions', discId);
      const payload: Record<string, unknown> = {
        ownerId: uid,
        auctionId: sanitizeIdPart(a.id, 64),
        id: discId,
        senderRole: d.senderRole,
        alias: clampStr(d.alias, 16, 'v0A1'),
        text: clampStr(d.text, 4000, '-'),
        time: clampStr(d.time, 40, '09:00 WIB'),
        seq: dIdx,
        createdAt: serverTimestamp(),
      };
      if (d.vendorId) payload.vendorId = clampStr(d.vendorId, 64);
      if (d.vendorCompany) payload.vendorCompany = clampStr(d.vendorCompany, 160);
      if (d.vendorName) payload.vendorName = clampStr(d.vendorName, 120);
      if (d.procurementPic) payload.procurementPic = clampStr(d.procurementPic, 120);
      queue.set(discRef, payload);
    }
  }

  await queue.commitAll((pct) => {
    const scaled = 10 + Math.round(pct * 0.85);
    onProgress?.(
      scaled,
      pct < 35
        ? 'Menyimpan 1.000 data Vendor & tim Procurement...'
        : 'Menyimpan 200 Submit Penawaran, penawaran & sesi diskusi...'
    );
  }, 'seedAllPortalData');

  // Mark user workspace as seeded
  try {
    const finalBatch = writeBatch(db);
    finalBatch.update(doc(db, 'users', uid), {
      seededVersion: CURRENT_SEED_VERSION,
      updatedAt: serverTimestamp(),
    });
    await finalBatch.commit();
    onProgress?.(100, 'Database Firestore siap digunakan.');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// ==================== SUBSCRIPTIONS ====================

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserWorkspaceDoc) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as UserWorkspaceDoc);
      }
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeToProcurementMembers(
  uid: string,
  onData: (members: ProcurementMember[]) => void
): Unsubscribe {
  const path = 'procurementMembers';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  const orderIndex = new Map(PROCUREMENT_TEAM.map((m, idx) => [m.id, idx]));

  return onSnapshot(
    q,
    (snap) => {
      const list: ProcurementMember[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const seedIndex = Number(raw.avatarSeedIndex ?? 1101);
        const isFemale = Boolean(raw.avatarIsFemale);
        return {
          id: String(raw.id),
          initials: String(raw.initials),
          avatarUrl: generateUniqueAvatar(seedIndex, isFemale),
          avatarSeedIndex: seedIndex,
          avatarIsFemale: isFemale,
          name: String(raw.name),
          title: String(raw.title),
          section: raw.section as ProcurementMember['section'],
          isLead: Boolean(raw.isLead),
          email: String(raw.email),
          phone: String(raw.phone),
          colorClass: raw.colorClass as ProcurementMember['colorClass'],
          online: Boolean(raw.online),
          muted: Boolean(raw.muted),
          fav: Boolean(raw.fav),
        };
      });
      list.sort(
        (a, b) => (orderIndex.get(a.id) ?? 999) - (orderIndex.get(b.id) ?? 999)
      );
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToVendors(
  uid: string,
  onData: (vendors: VendorContact[]) => void
): Unsubscribe {
  const path = 'vendors';
  const q = query(collection(db, path), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const list: VendorContact[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const seedIndex = Number(raw.avatarSeedIndex ?? 0);
        const isFemale = Boolean(raw.avatarIsFemale);
        return {
          id: String(raw.id),
          initials: String(raw.initials),
          avatarUrl: generateUniqueAvatar(seedIndex, isFemale),
          avatarSeedIndex: seedIndex,
          avatarIsFemale: isFemale,
          name: String(raw.name),
          company: String(raw.company),
          email: String(raw.email),
          phone: String(raw.phone),
          colorClass: raw.colorClass as VendorContact['colorClass'],
          online: Boolean(raw.online),
          muted: Boolean(raw.muted),
          fav: Boolean(raw.fav),
          baseTime: String(raw.baseTime),
          baseUnread: Number(raw.baseUnread ?? 0),
          basePreview: String(raw.basePreview ?? ''),
          assignedProcurementId: String(raw.assignedProcurementId ?? 'proc-kp'),
          defaultMessages: Array.isArray(raw.defaultMessages)
            ? (raw.defaultMessages as ThreadMessage[])
            : [],
        };
      });

      list.sort((a, b) => {
        const na = Number(a.id.replace('v-', '')) || 99999;
        const nb = Number(b.id.replace('v-', '')) || 99999;
        return na - nb;
      });
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToThreads(
  uid: string,
  onData: (threads: Record<string, DirectThread>) => void
): Unsubscribe {
  const path = 'threads';
  const q = query(collection(db, path), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, DirectThread> = {};
      for (const d of snap.docs) {
        const raw = d.data() as Record<string, unknown>;
        const vendorId = String(raw.vendorId);
        map[vendorId] = {
          messages: [],
          lastTime: String(raw.lastTime ?? ''),
          lastPreview: String(raw.lastPreview ?? ''),
          lastSender: (raw.lastSender as DirectThread['lastSender']) ?? 'none',
          lastSenderName: String(raw.lastSenderName ?? ''),
          unreadForVendor: Number(raw.unreadForVendor ?? 0),
          unreadForProcurement: Number(raw.unreadForProcurement ?? 0),
          messageCount: Number(raw.messageCount ?? 0),
          updatedAt: Number(raw.updatedAtMs ?? 0),
        };
      }
      onData(map);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToThreadMessages(
  uid: string,
  vendorId: string,
  onData: (messages: ThreadMessage[], docIds: string[]) => void
): Unsubscribe {
  const threadDocId = scopedDocId(uid, vendorId);
  const path = `threads/${threadDocId}/messages`;
  const q = query(collection(db, path), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          docId: d.id,
          seq: Number(raw.seq ?? 0),
          msg: {
            sender: raw.sender as ThreadMessage['sender'],
            senderName: String(raw.senderName),
            senderRoleLabel: raw.senderRoleLabel ? String(raw.senderRoleLabel) : undefined,
            text: String(raw.text),
            time: String(raw.time),
          } satisfies ThreadMessage,
        };
      });
      items.sort((a, b) => a.seq - b.seq);
      onData(
        items.map((x) => x.msg),
        items.map((x) => x.docId)
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToAuctions(
  uid: string,
  onData: (auctions: ReverseAuction[]) => void
): Unsubscribe {
  const path = 'auctions';
  const q = query(collection(db, path), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const list: ReverseAuction[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: String(raw.id),
          rfq: String(raw.rfq),
          title: String(raw.title),
          status: raw.status as AuctionStatus,
          secondsLeft: Number(raw.secondsLeft ?? 0),
          deadline: String(raw.deadline),
          rule: String(raw.rule),
          spec: String(raw.spec),
          qty: String(raw.qty),
          address: String(raw.address),
          bids: [],
          history: [],
          vendors: [],
          discussions: [],
          bidCount: Number(raw.bidCount ?? 0),
          vendorCount: Number(raw.vendorCount ?? 0),
          historyCount: Number(raw.historyCount ?? 0),
          discussionCount: Number(raw.discussionCount ?? 0),
        };
      });
      list.sort(compareAuctionsByUrgency);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeToAuctionDetails(
  uid: string,
  auctionId: string,
  onUpdate: (partial: Partial<AuctionDetailsPayload>) => void
): Unsubscribe {
  const auctionDocId = scopedDocId(uid, auctionId);

  const bidsPath = `auctions/${auctionDocId}/bids`;
  const historyPath = `auctions/${auctionDocId}/history`;
  const vendorsPath = `auctions/${auctionDocId}/invitedVendors`;
  const discussionsPath = `auctions/${auctionDocId}/discussions`;

  const unsubBids = onSnapshot(
    query(collection(db, bidsPath), where('ownerId', '==', uid)),
    (snap) => {
      const docIdsByVendor: Record<string, string> = {};
      const bids: AuctionBid[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const vendor = String(raw.vendor);
        docIdsByVendor[vendor] = d.id;
        return {
          rank: Number(raw.rank ?? 1),
          vendor,
          excl: String(raw.excl),
          exclNumeric: Number(raw.exclNumeric ?? 0),
          ppn: String(raw.ppn),
          incl: String(raw.incl),
          count: Number(raw.count ?? 1),
          time: String(raw.time),
          file: String(raw.file),
        };
      });
      bids.sort((a, b) => a.exclNumeric - b.exclNumeric);
      bids.forEach((b, idx) => {
        b.rank = idx + 1;
      });
      onUpdate({ bids, bidDocIdsByVendor: docIdsByVendor });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, bidsPath)
  );

  const unsubHistory = onSnapshot(
    query(collection(db, historyPath), where('ownerId', '==', uid)),
    (snap) => {
      const items = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          seq: Number(raw.seq ?? 0),
          item: {
            time: String(raw.time),
            text: String(raw.text),
            actor: String(raw.actor),
            highlight: Boolean(raw.highlight),
          } satisfies AuctionHistoryItem,
        };
      });
      items.sort((a, b) => b.seq - a.seq);
      onUpdate({ history: items.map((x) => x.item) });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, historyPath)
  );

  const unsubVendors = onSnapshot(
    query(collection(db, vendorsPath), where('ownerId', '==', uid)),
    (snap) => {
      const vendorDocIdsByName: Record<string, string> = {};
      const vendors: AuctionVendorItem[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const name = String(raw.name);
        vendorDocIdsByName[name] = d.id;
        return {
          name,
          status: raw.status as InvitedVendorStatus,
        };
      });
      onUpdate({ vendors, vendorDocIdsByName });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, vendorsPath)
  );

  const unsubDiscussions = onSnapshot(
    query(collection(db, discussionsPath), where('ownerId', '==', uid)),
    (snap) => {
      const items = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          seq: Number(raw.seq ?? 0),
          msg: {
            id: String(raw.id),
            senderRole: raw.senderRole as AuctionDiscussionMessage['senderRole'],
            alias: String(raw.alias),
            vendorId: raw.vendorId ? String(raw.vendorId) : undefined,
            vendorCompany: raw.vendorCompany ? String(raw.vendorCompany) : undefined,
            vendorName: raw.vendorName ? String(raw.vendorName) : undefined,
            procurementPic: raw.procurementPic ? String(raw.procurementPic) : undefined,
            text: String(raw.text),
            time: String(raw.time),
          } satisfies AuctionDiscussionMessage,
        };
      });
      items.sort((a, b) => a.seq - b.seq);
      onUpdate({ discussions: items.map((x) => x.msg) });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, discussionsPath)
  );

  return () => {
    unsubBids();
    unsubHistory();
    unsubVendors();
    unsubDiscussions();
  };
}

// ==================== MUTATIONS ====================

export async function updateUserWorkspacePrefs(
  uid: string,
  patch: Partial<
    Pick<
      UserWorkspaceDoc,
      | 'simulationRole'
      | 'activeVendorId'
      | 'activeProcurementId'
      | 'procurementDeskMuted'
      | 'procurementDeskFav'
    >
  >
) {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.simulationRole !== undefined) clean.simulationRole = patch.simulationRole;
    if (patch.activeVendorId !== undefined)
      clean.activeVendorId = sanitizeIdPart(patch.activeVendorId, 64);
    if (patch.activeProcurementId !== undefined)
      clean.activeProcurementId = sanitizeIdPart(patch.activeProcurementId, 64);
    if (patch.procurementDeskMuted !== undefined)
      clean.procurementDeskMuted = Boolean(patch.procurementDeskMuted);
    if (patch.procurementDeskFav !== undefined)
      clean.procurementDeskFav = Boolean(patch.procurementDeskFav);
    batch.update(doc(db, 'users', uid), clean);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistDirectMessage(params: {
  uid: string;
  vendor: VendorContact;
  existingThread: DirectThread | undefined;
  existingMessageCount: number;
  senderRole: SimulationRole;
  senderName: string;
  senderRoleLabel: string;
  text: string;
}) {
  const {
    uid,
    vendor,
    existingThread,
    existingMessageCount,
    senderRole,
    senderName,
    senderRoleLabel,
    text,
  } = params;

  const threadDocId = scopedDocId(uid, vendor.id);
  const threadRef = doc(db, 'threads', threadDocId);
  const cleanText = clampStr(text, 4000, '-');
  const time = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  try {
    const batch = writeBatch(db);
    let nextSeq = existingMessageCount;

    if (!existingThread) {
      const defaults = vendor.defaultMessages.slice(0, 10);
      nextSeq = defaults.length;

      batch.set(threadRef, {
        vendorId: vendor.id,
        ownerId: uid,
        lastTime: 'Baru saja',
        lastPreview: clampStr(cleanText, 500, ''),
        lastSender: senderRole,
        lastSenderName: clampStr(senderName, 120, 'Pengguna'),
        unreadForVendor: senderRole === 'procurement' ? 1 : 0,
        unreadForProcurement: senderRole === 'vendor' ? 1 : 0,
        messageCount: defaults.length + 1,
        updatedAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (let i = 0; i < defaults.length; i++) {
        const m = defaults[i];
        batch.set(doc(db, 'threads', threadDocId, 'messages', `msg_${i}`), {
          ownerId: uid,
          vendorId: vendor.id,
          sender: m.sender,
          senderName: clampStr(m.senderName, 120, vendor.name),
          senderRoleLabel: clampStr(m.senderRoleLabel, 120, vendor.company),
          text: clampStr(m.text, 4000, '-'),
          time: clampStr(m.time, 40, '09.00'),
          seq: i,
          createdAt: serverTimestamp(),
        });
      }
    } else {
      batch.update(threadRef, {
        lastTime: 'Baru saja',
        lastPreview: clampStr(cleanText, 500, ''),
        lastSender: senderRole,
        lastSenderName: clampStr(senderName, 120, 'Pengguna'),
        unreadForVendor:
          senderRole === 'procurement' ? existingThread.unreadForVendor + 1 : 0,
        unreadForProcurement:
          senderRole === 'vendor' ? existingThread.unreadForProcurement + 1 : 0,
        messageCount: nextSeq + 1,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    }

    const newMsgId = `msg_${nextSeq}_${Date.now()}`;
    batch.set(doc(db, 'threads', threadDocId, 'messages', newMsgId), {
      ownerId: uid,
      vendorId: vendor.id,
      sender: senderRole,
      senderName: clampStr(senderName, 120, 'Pengguna'),
      senderRoleLabel: clampStr(senderRoleLabel, 120, ''),
      text: cleanText,
      time: clampStr(time, 40, 'Baru saja'),
      seq: nextSeq,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `threads/${threadDocId}`);
  }
}

export async function persistMarkThreadRead(params: {
  uid: string;
  vendor: VendorContact;
  existingThread: DirectThread | undefined;
  readerRole: SimulationRole;
}) {
  const { uid, vendor, existingThread, readerRole } = params;
  const threadDocId = scopedDocId(uid, vendor.id);
  const threadRef = doc(db, 'threads', threadDocId);

  try {
    if (!existingThread) {
      if (readerRole === 'procurement' && vendor.baseUnread > 0) {
        const batch = writeBatch(db);
        const defaults = vendor.defaultMessages.slice(0, 10);
        const lastMsg = defaults[defaults.length - 1];
        batch.set(threadRef, {
          vendorId: vendor.id,
          ownerId: uid,
          lastTime: clampStr(vendor.baseTime, 40, '09.00'),
          lastPreview: clampStr(lastMsg?.text ?? vendor.basePreview, 500, ''),
          lastSender: lastMsg?.sender ?? 'none',
          lastSenderName: clampStr(lastMsg?.senderName ?? vendor.name, 120, vendor.name),
          unreadForVendor: 0,
          unreadForProcurement: 0,
          messageCount: defaults.length,
          updatedAtMs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        for (let i = 0; i < defaults.length; i++) {
          const m = defaults[i];
          batch.set(doc(db, 'threads', threadDocId, 'messages', `msg_${i}`), {
            ownerId: uid,
            vendorId: vendor.id,
            sender: m.sender,
            senderName: clampStr(m.senderName, 120, vendor.name),
            senderRoleLabel: clampStr(m.senderRoleLabel, 120, vendor.company),
            text: clampStr(m.text, 4000, '-'),
            time: clampStr(m.time, 40, '09.00'),
            seq: i,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'vendors', scopedDocId(uid, vendor.id)), {
          baseUnread: 0,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
      return;
    }

    if (readerRole === 'vendor' && existingThread.unreadForVendor === 0) return;
    if (readerRole === 'procurement' && existingThread.unreadForProcurement === 0) return;

    const batch = writeBatch(db);
    batch.update(threadRef, {
      unreadForVendor: readerRole === 'vendor' ? 0 : existingThread.unreadForVendor,
      unreadForProcurement:
        readerRole === 'procurement' ? 0 : existingThread.unreadForProcurement,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `threads/${threadDocId}`);
  }
}

export async function persistMarkAllRead(params: {
  uid: string;
  readerRole: SimulationRole;
  vendors: VendorContact[];
  threads: Record<string, DirectThread>;
  activeVendor: VendorContact;
}) {
  const { uid, readerRole, vendors, threads, activeVendor } = params;
  if (readerRole === 'vendor') {
    await persistMarkThreadRead({
      uid,
      vendor: activeVendor,
      existingThread: threads[activeVendor.id],
      readerRole: 'vendor',
    });
    return;
  }

  try {
    let batch = writeBatch(db);
    let count = 0;
    const flush = async () => {
      if (count > 0) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    };

    for (const v of vendors) {
      if (v.baseUnread > 0) {
        batch.update(doc(db, 'vendors', scopedDocId(uid, v.id)), {
          baseUnread: 0,
          updatedAt: serverTimestamp(),
        });
        count += 1;
        if (count >= 400) await flush();
      }
    }

    for (const [vendorId, thread] of Object.entries(threads)) {
      if (thread.unreadForProcurement > 0) {
        batch.update(doc(db, 'threads', scopedDocId(uid, vendorId)), {
          unreadForProcurement: 0,
          updatedAt: serverTimestamp(),
        });
        count += 1;
        if (count >= 400) await flush();
      }
    }

    await flush();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'threads');
  }
}

export async function persistVendorFlag(
  uid: string,
  vendorId: string,
  field: 'muted' | 'fav',
  value: boolean
) {
  const docId = scopedDocId(uid, vendorId);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'vendors', docId), {
      [field]: value,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vendors/${docId}`);
  }
}

export async function persistClearDirectThread(
  uid: string,
  vendor: VendorContact,
  existingThread: DirectThread | undefined,
  existingMessageDocIds: string[]
) {
  const threadDocId = scopedDocId(uid, vendor.id);
  const threadRef = doc(db, 'threads', threadDocId);

  try {
    let batch = writeBatch(db);
    let ops = 0;
    const flush = async () => {
      if (ops > 0) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    };

    if (!existingThread) {
      batch.set(threadRef, {
        vendorId: vendor.id,
        ownerId: uid,
        lastTime: 'Baru saja',
        lastPreview: '',
        lastSender: 'none',
        lastSenderName: '',
        unreadForVendor: 0,
        unreadForProcurement: 0,
        messageCount: 0,
        updatedAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    } else {
      batch.update(threadRef, {
        lastTime: 'Baru saja',
        lastPreview: '',
        lastSender: 'none',
        lastSenderName: '',
        unreadForVendor: 0,
        unreadForProcurement: 0,
        messageCount: 0,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    }

    for (const msgId of existingMessageDocIds) {
      batch.delete(doc(db, 'threads', threadDocId, 'messages', msgId));
      ops += 1;
      if (ops >= 400) await flush();
    }

    await flush();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `threads/${threadDocId}`);
  }
}

// ==================== SUBMIT PENAWARAN MUTATIONS ====================

export async function persistCreateAuction(uid: string, auction: ReverseAuction) {
  const auctionDocId = scopedDocId(uid, auction.id);
  const auctionRef = doc(db, 'auctions', auctionDocId);

  try {
    const batch = writeBatch(db);
    batch.set(auctionRef, {
      id: sanitizeIdPart(auction.id, 64),
      ownerId: uid,
      rfq: clampStr(auction.rfq, 40, 'RFQ v1'),
      title: clampStr(auction.title, 240, 'Submit Penawaran'),
      status: auction.status,
      secondsLeft: Math.max(0, Math.floor(auction.secondsLeft)),
      deadline: clampStr(auction.deadline, 120, 'Batas: Baru dibuat (+6 jam)'),
      rule: clampStr(auction.rule, 300, 'Sesi Submit Penawaran ditutup saat batas waktu tercapai'),
      spec: clampStr(auction.spec, 1000, '-'),
      qty: clampStr(auction.qty, 80, '1 Unit'),
      address: clampStr(auction.address, 500, '-'),
      bidCount: auction.bids.length,
      vendorCount: auction.vendors.length,
      historyCount: auction.history.length,
      discussionCount: auction.discussions.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    auction.history.forEach((h, idx) => {
      batch.set(doc(db, 'auctions', auctionDocId, 'history', `hist_${idx}`), {
        ownerId: uid,
        auctionId: sanitizeIdPart(auction.id, 64),
        time: clampStr(h.time, 60, 'Baru saja'),
        text: clampStr(h.text, 500, 'Sesi Submit Penawaran dibuat'),
        actor: clampStr(h.actor, 240, 'Procurement'),
        highlight: Boolean(h.highlight),
        seq: idx + 1,
        createdAt: serverTimestamp(),
      });
    });

    auction.vendors.forEach((v, idx) => {
      batch.set(
        doc(
          db,
          'auctions',
          auctionDocId,
          'invitedVendors',
          hashStableId('iv', `${idx}_${v.name}`)
        ),
        {
          ownerId: uid,
          auctionId: sanitizeIdPart(auction.id, 64),
          name: clampStr(v.name, 240, 'Vendor'),
          status: v.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      );
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auctions/${auctionDocId}`);
  }
}

export async function persistAuctionStatusChange(params: {
  uid: string;
  auction: ReverseAuction;
  newStatus: AuctionStatus;
  actorName: string;
  historyText?: string;
  nextDeadline?: string;
  nextSecondsLeft?: number;
}) {
  const {
    uid,
    auction,
    newStatus,
    actorName,
    historyText,
    nextDeadline,
    nextSecondsLeft,
  } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const currentHistCount = auction.historyCount ?? auction.history.length;
  const isClosing = newStatus === 'Ditutup' || newStatus === 'Dibatalkan';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'auctions', auctionDocId), {
      status: newStatus,
      secondsLeft:
        nextSecondsLeft !== undefined
          ? Math.max(0, Math.floor(nextSecondsLeft))
          : isClosing
          ? 0
          : Math.max(0, Math.floor(auction.secondsLeft)),
      deadline: clampStr(nextDeadline ?? auction.deadline, 120, auction.deadline),
      historyCount: currentHistCount + 1,
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, 'auctions', auctionDocId, 'history', `hist_${Date.now()}`),
      {
        ownerId: uid,
        auctionId: sanitizeIdPart(auction.id, 64),
        time: 'Baru saja',
        text: clampStr(historyText ?? `Status diubah menjadi ${newStatus}`, 500, '-'),
        actor: clampStr(actorName, 240, 'Procurement'),
        highlight: false,
        seq: currentHistCount + Date.now(),
        createdAt: serverTimestamp(),
      }
    );

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${auctionDocId}`);
  }
}

export async function persistSubmitAuctionBid(params: {
  uid: string;
  auction: ReverseAuction;
  existingDetails: AuctionDetailsPayload | undefined;
  vendorLabel: string;
  numericAmount: number;
  fileName: string;
}) {
  const { uid, auction, existingDetails, vendorLabel, numericAmount, fileName } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const ppnVal = Math.round(numericAmount * 0.11 * 100) / 100;
  const inclVal = Math.round((numericAmount + ppnVal) * 100) / 100;
  const nowStr = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const timeLabel = `27 Nov 2026 ${nowStr} WIB`;
  const cleanFile = clampStr(fileName, 240, 'Penawaran_Vendor.pdf');
  const cleanVendor = clampStr(vendorLabel, 240, 'Vendor');

  const currentBids = existingDetails?.bids ?? auction.bids;
  const bidDocIds = existingDetails?.bidDocIdsByVendor ?? {};
  const vendorDocIds = existingDetails?.vendorDocIdsByName ?? {};
  const currentVendors = existingDetails?.vendors ?? auction.vendors;

  const existingBid = currentBids.find((b) => b.vendor === cleanVendor);
  const updatedList: (AuctionBid & { docId: string; isNew?: boolean })[] = currentBids.map(
    (b) => ({
      ...b,
      docId: bidDocIds[b.vendor] ?? hashStableId('bid', b.vendor),
    })
  );

  if (existingBid) {
    const idx = updatedList.findIndex((b) => b.vendor === cleanVendor);
    updatedList[idx] = {
      ...updatedList[idx],
      excl: formatRupiah(numericAmount),
      exclNumeric: numericAmount,
      ppn: formatRupiah(ppnVal),
      incl: formatRupiah(inclVal),
      count: existingBid.count + 1,
      time: timeLabel,
      file: cleanFile,
    };
  } else {
    updatedList.push({
      rank: updatedList.length + 1,
      vendor: cleanVendor,
      excl: formatRupiah(numericAmount),
      exclNumeric: numericAmount,
      ppn: formatRupiah(ppnVal),
      incl: formatRupiah(inclVal),
      count: 1,
      time: timeLabel,
      file: cleanFile,
      docId: hashStableId('bid', cleanVendor),
      isNew: true,
    });
  }

  updatedList.sort((a, b) => a.exclNumeric - b.exclNumeric);
  updatedList.forEach((b, i) => {
    b.rank = i + 1;
  });

  const existingVendorItem = currentVendors.find((v) => v.name === cleanVendor);
  const currentHistCount = auction.historyCount ?? auction.history.length;
  const nextVendorCount = existingVendorItem
    ? currentVendors.length
    : currentVendors.length + 1;

  try {
    const batch = writeBatch(db);

    for (const b of updatedList) {
      const bidRef = doc(db, 'auctions', auctionDocId, 'bids', b.docId);
      if (b.isNew) {
        batch.set(bidRef, {
          ownerId: uid,
          auctionId: sanitizeIdPart(auction.id, 64),
          rank: b.rank,
          vendor: b.vendor,
          excl: b.excl,
          exclNumeric: b.exclNumeric,
          ppn: b.ppn,
          incl: b.incl,
          count: b.count,
          time: b.time,
          file: b.file,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(bidRef, {
          rank: b.rank,
          excl: b.excl,
          exclNumeric: b.exclNumeric,
          ppn: b.ppn,
          incl: b.incl,
          count: b.count,
          time: b.time,
          file: b.file,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (existingVendorItem) {
      const ivDocId =
        vendorDocIds[cleanVendor] ?? hashStableId('iv', `0_${cleanVendor}`);
      batch.update(doc(db, 'auctions', auctionDocId, 'invitedVendors', ivDocId), {
        status: 'Sudah Bid',
        updatedAt: serverTimestamp(),
      });
    } else {
      const ivDocId = hashStableId('iv', `new_${cleanVendor}_${Date.now()}`);
      batch.set(doc(db, 'auctions', auctionDocId, 'invitedVendors', ivDocId), {
        ownerId: uid,
        auctionId: sanitizeIdPart(auction.id, 64),
        name: cleanVendor,
        status: 'Sudah Bid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'auctions', auctionDocId, 'history', `hist_${Date.now()}`), {
      ownerId: uid,
      auctionId: sanitizeIdPart(auction.id, 64),
      time: clampStr(timeLabel, 60, 'Baru saja'),
      text: clampStr(`Penawaran ${formatRupiah(numericAmount)} · ${cleanFile}`, 500, '-'),
      actor: cleanVendor,
      highlight: true,
      seq: currentHistCount + Date.now(),
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'auctions', auctionDocId), {
      bidCount: updatedList.length,
      vendorCount: nextVendorCount,
      historyCount: currentHistCount + 1,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `auctions/${auctionDocId}/bids`);
  }
}

export async function persistAuctionDiscussion(params: {
  uid: string;
  auction: ReverseAuction;
  msg: AuctionDiscussionMessage;
}) {
  const { uid, auction, msg } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const discId = sanitizeIdPart(msg.id, 80);
  const currentDiscCount = auction.discussionCount ?? auction.discussions.length;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    auctionId: sanitizeIdPart(auction.id, 64),
    id: discId,
    senderRole: msg.senderRole,
    alias: clampStr(msg.alias, 16, 'v0A1'),
    text: clampStr(msg.text, 4000, '-'),
    time: clampStr(msg.time || formatClockWIB(new Date()), 40, '09:00 WIB'),
    seq: currentDiscCount + Date.now(),
    createdAt: serverTimestamp(),
  };
  if (msg.vendorId) payload.vendorId = clampStr(msg.vendorId, 64);
  if (msg.vendorCompany) payload.vendorCompany = clampStr(msg.vendorCompany, 160);
  if (msg.vendorName) payload.vendorName = clampStr(msg.vendorName, 120);
  if (msg.procurementPic) payload.procurementPic = clampStr(msg.procurementPic, 120);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'auctions', auctionDocId, 'discussions', discId), payload);
    batch.update(doc(db, 'auctions', auctionDocId), {
      discussionCount: currentDiscCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `auctions/${auctionDocId}/discussions/${discId}`
    );
  }
}

export async function persistAddInvitedVendor(params: {
  uid: string;
  auction: ReverseAuction;
  vendorName: string;
  status: InvitedVendorStatus;
  actorName: string;
  currentVendorCount: number;
}) {
  const { uid, auction, vendorName, status, actorName, currentVendorCount } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const ivDocId = hashStableId('iv', `add_${vendorName}_${Date.now()}`);
  const currentHistCount = auction.historyCount ?? auction.history.length;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'auctions', auctionDocId, 'invitedVendors', ivDocId), {
      ownerId: uid,
      auctionId: sanitizeIdPart(auction.id, 64),
      name: clampStr(vendorName, 240, 'Vendor'),
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auctions', auctionDocId, 'history', `hist_${Date.now()}`), {
      ownerId: uid,
      auctionId: sanitizeIdPart(auction.id, 64),
      time: 'Baru saja',
      text: clampStr(`Vendor ditambahkan · ${vendorName}`, 500, '-'),
      actor: clampStr(actorName, 240, 'Procurement'),
      highlight: false,
      seq: currentHistCount + Date.now(),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'auctions', auctionDocId), {
      vendorCount: currentVendorCount + 1,
      historyCount: currentHistCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `auctions/${auctionDocId}/invitedVendors`
    );
  }
}

export async function persistUpdateInvitedVendorStatus(params: {
  uid: string;
  auctionId: string;
  invitedVendorDocId: string;
  status: InvitedVendorStatus;
}) {
  const { uid, auctionId, invitedVendorDocId, status } = params;
  const auctionDocId = scopedDocId(uid, auctionId);
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'auctions', auctionDocId, 'invitedVendors', invitedVendorDocId),
      {
        status,
        updatedAt: serverTimestamp(),
      }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `auctions/${auctionDocId}/invitedVendors/${invitedVendorDocId}`
    );
  }
}

export async function persistRemoveInvitedVendor(params: {
  uid: string;
  auction: ReverseAuction;
  invitedVendorDocId: string;
  currentVendorCount: number;
}) {
  const { uid, auction, invitedVendorDocId, currentVendorCount } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const currentHistCount = auction.historyCount ?? auction.history.length;

  try {
    const batch = writeBatch(db);
    batch.delete(
      doc(db, 'auctions', auctionDocId, 'invitedVendors', invitedVendorDocId)
    );
    batch.update(doc(db, 'auctions', auctionDocId), {
      vendorCount: Math.max(0, currentVendorCount - 1),
      historyCount: currentHistCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `auctions/${auctionDocId}/invitedVendors/${invitedVendorDocId}`
    );
  }
}

export async function persistLogAttachmentsSent(params: {
  uid: string;
  auction: ReverseAuction;
  actorName: string;
  targetEmail: string;
  fileCount: number;
}) {
  const { uid, auction, actorName, targetEmail, fileCount } = params;
  const auctionDocId = scopedDocId(uid, auction.id);
  const currentHistCount = auction.historyCount ?? auction.history.length;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'auctions', auctionDocId, 'history', `hist_${Date.now()}`), {
      ownerId: uid,
      auctionId: sanitizeIdPart(auction.id, 64),
      time: 'Baru saja',
      text: clampStr(
        `Mengirim ${fileCount} lampiran penawaran ke ${targetEmail}`,
        500,
        '-'
      ),
      actor: clampStr(actorName, 240, 'Procurement'),
      highlight: false,
      seq: currentHistCount + Date.now(),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'auctions', auctionDocId), {
      historyCount: currentHistCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `auctions/${auctionDocId}`
    );
  }
}
