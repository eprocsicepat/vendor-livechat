import type { AuctionStatus, ReverseAuction } from './types/chat';

const statusRank: Record<AuctionStatus, number> = {
  Live: 0, Paused: 1, Draf: 2, Ditutup: 3, Dibatalkan: 4,
};

export function compareAuctionsByUrgency(a: ReverseAuction, b: ReverseAuction): number {
  const rankDiff = statusRank[a.status] - statusRank[b.status];
  if (rankDiff !== 0) return rankDiff;

  // Selecting a room refreshes serverTime. Rounded countdowns can alternate
  // between a tie and a one-second gap even when neither deadline changed.
  if (a.status === 'Live' && a.createOptions && b.createOptions) {
    return a.createOptions.deadline - b.createOptions.deadline || b.id.localeCompare(a.id);
  }
  // Paused rooms have a frozen duration. Demo data may lack a deadline.
  if (a.status === 'Paused' || a.status === 'Live') return a.secondsLeft - b.secondsLeft;
  return 0;
}

export function formatAuctionCountdown(seconds: number): string {
  if (seconds <= 0) return '00:00:00';
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${remainder}`;
}
