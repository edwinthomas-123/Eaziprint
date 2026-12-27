import { doc, getDoc, collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { User } from 'firebase/auth';
import { Shop } from '../types';

export interface PartnerCheckResult {
  isPartner: boolean;
  isPending: boolean;
  isRejected?: boolean;
  shop: Shop | null;
}

const PARTNER_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedPartnerStatus: { uid: string; result: PartnerCheckResult; timestamp: number } | null = null;

export function clearPartnerCache(uid?: string): void {
  if (!uid || cachedPartnerStatus?.uid === uid) {
    cachedPartnerStatus = null;
  }
}

export async function checkPartnerStatus(user: User | null): Promise<PartnerCheckResult> {
  if (!user) {
    return { isPartner: false, isPending: false, shop: null };
  }

  // Admin always has partner privileges and is auto-approved
  if (user.email && user.email.toLowerCase() === 'edwinmoothedan2006@gmail.com') {
    return { 
      isPartner: true, 
      isPending: false,
      shop: { 
        id: user.uid, 
        name: 'EaziPrints Partner Shop',
        ownerId: user.uid, 
        isOpen: true, 
        rating: 5, 
        status: 'approved',
        address: 'Kochi, Kerala',
        district: 'Ernakulam',
        location: { lat: 9.9312, lng: 76.2673 }
      } as Shop 
    };
  }

  const now = Date.now();
  if (cachedPartnerStatus && cachedPartnerStatus.uid === user.uid && now - cachedPartnerStatus.timestamp < PARTNER_CACHE_TTL_MS) {
    return cachedPartnerStatus.result;
  }

  try {
    let shopData: Shop | null = null;

    // 1. Direct shop doc by user.uid
    const shopDoc = await getDoc(doc(db, 'shops', user.uid));
    if (shopDoc.exists()) {
      shopData = { id: shopDoc.id, ...shopDoc.data() } as Shop;
    } else {
      // 2. Query shops where ownerId == user.uid
      const q = query(collection(db, 'shops'), where('ownerId', '==', user.uid), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        shopData = { id: snap.docs[0].id, ...snap.docs[0].data() } as Shop;
      }
    }

    if (shopData) {
      const isApproved = shopData.status === 'approved';
      const isPending = shopData.status === 'pending' || !shopData.status; // Default to pending until approved
      const isRejected = shopData.status === 'rejected';

      const result: PartnerCheckResult = {
        isPartner: isApproved,
        isPending: !isApproved && isPending,
        isRejected,
        shop: shopData
      };

      cachedPartnerStatus = { uid: user.uid, result, timestamp: now };
      return result;
    }
  } catch (err) {
    console.warn('Could not verify partner status via Firestore:', err);
  }

  const result: PartnerCheckResult = { isPartner: false, isPending: false, shop: null };
  cachedPartnerStatus = { uid: user.uid, result, timestamp: now };
  return result;
}
