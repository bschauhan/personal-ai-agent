import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentApiService,
  type DealAlert,
  type ShoppingWatchlist,
  type TrustedStore,
} from '../../core/agent-api.service';

@Component({
  selector: 'app-watchlists',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './watchlists.component.html',
  styleUrl: './watchlists.component.css',
})
export class WatchlistsComponent implements OnInit {
  private readonly api = inject(AgentApiService);

  readonly watchlists = signal<ShoppingWatchlist[]>([]);
  readonly stores = signal<TrustedStore[]>([]);
  readonly deals = signal<DealAlert[]>([]);
  readonly error = signal<string | null>(null);

  itemQuery = '';
  conditionType: 'new' | 'refurbished' | 'any' = 'refurbished';
  maxPrice = 30000;
  currency = 'INR';

  storeName = '';
  storeDomain = '';
  storeCountry = 'IN';

  ngOnInit(): void {
    this.refreshAll();
  }

  refreshAll(): void {
    this.error.set(null);
    this.api.getWatchlists().subscribe({
      next: (data) => this.watchlists.set(data),
      error: (err) => this.error.set(err?.error?.error ?? 'Failed to load watchlists.'),
    });
    this.api.getTrustedStores().subscribe({
      next: (data) => this.stores.set(data),
      error: () => undefined,
    });
    this.api.getDeals().subscribe({
      next: (data) => this.deals.set(data),
      error: () => undefined,
    });
  }

  addWatchlist(): void {
    if (!this.itemQuery.trim() || this.maxPrice <= 0) return;
    this.api
      .createWatchlist({
        itemQuery: this.itemQuery.trim(),
        conditionType: this.conditionType,
        maxPrice: Number(this.maxPrice),
        currency: this.currency,
      })
      .subscribe({
        next: (created) => {
          this.watchlists.update((list) => [created, ...list]);
          this.itemQuery = '';
        },
        error: (err) => this.error.set(err?.error?.error ?? 'Failed to add watchlist.'),
      });
  }

  toggleWatchlist(item: ShoppingWatchlist): void {
    const nextState = !item.isActive;
    this.api.toggleWatchlist(item.id, nextState).subscribe({
      next: () => {
        this.watchlists.update((list) =>
          list.map((w) => (w.id === item.id ? { ...w, isActive: nextState } : w)),
        );
      },
    });
  }

  removeWatchlist(id: number): void {
    this.api.deleteWatchlist(id).subscribe({
      next: () => this.watchlists.update((list) => list.filter((w) => w.id !== id)),
    });
  }

  addStore(): void {
    if (!this.storeName.trim() || !this.storeDomain.trim()) return;
    this.api
      .createTrustedStore({
        name: this.storeName.trim(),
        domain: this.storeDomain.trim(),
        country: this.storeCountry.trim() || 'IN',
      })
      .subscribe({
        next: (created) => {
          this.stores.update((list) => [...list, created]);
          this.storeName = '';
          this.storeDomain = '';
        },
        error: (err) => this.error.set(err?.error?.error ?? 'Failed to add trusted store.'),
      });
  }

  toggleStore(store: TrustedStore): void {
    const nextState = !store.isActive;
    this.api.toggleTrustedStore(store.id, nextState).subscribe({
      next: () => {
        this.stores.update((list) =>
          list.map((s) => (s.id === store.id ? { ...s, isActive: nextState } : s)),
        );
      },
    });
  }

  removeStore(id: number): void {
    this.api.deleteTrustedStore(id).subscribe({
      next: () => this.stores.update((list) => list.filter((s) => s.id !== id)),
    });
  }
}
