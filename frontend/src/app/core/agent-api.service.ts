import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface HealthStatus {
  status: string;
  phase: number;
  mysqlConnected: boolean;
  geminiConfigured: boolean;
  telegramConfigured: boolean;
  telegramMode: 'polling' | 'webhook';
  telegramOwnerLocked: boolean;
  googleConfigured: boolean;
  googleConnected: boolean;
}

export interface GoogleConnectionStatus {
  configured: boolean;
  connected: boolean;
  expiresAt: string | null;
}

export interface UserPreferences {
  id: number;
  briefingTime: string;
  timezone: string;
  newsTopics: string[];
  aiLevel: 'beginner' | 'intermediate' | 'advanced';
  telegramUserId: number | null;
  telegramChatId: number | null;
}

export interface TrustedStore {
  id: number;
  name: string;
  domain: string;
  country: string;
  isActive: boolean;
}

export interface ShoppingWatchlist {
  id: number;
  itemQuery: string;
  conditionType: 'new' | 'refurbished' | 'any';
  minPrice: number | null;
  maxPrice: number;
  currency: string;
  isActive: boolean;
}

export interface DealAlert {
  id: number;
  watchlistId: number;
  storeDomain: string;
  title: string;
  price: number;
  currency: string;
  url: string;
  sentAt: string;
}

export interface DailyBriefing {
  id?: number;
  briefingDate: string;
  summaryText: string;
  deliveredVia: 'telegram' | 'web' | 'both';
  createdAt?: string;
}

export interface AgentLog {
  id: number;
  triggerType: 'cron' | 'telegram' | 'web';
  prompt: string;
  toolsUsed: string[];
  status: 'success' | 'error' | 'denied';
  errorMessage: string | null;
  createdAt: string;
}

export interface ChatResponse {
  reply: string;
  toolsUsed: string[];
}

@Injectable({ providedIn: 'root' })
export class AgentApiService {
  private readonly http = inject(HttpClient);

  getHealth(): Observable<HealthStatus> {
    return this.http.get<HealthStatus>('/health');
  }

  sendChat(message: string, sessionId = 'web:dashboard'): Observable<ChatResponse> {
    return this.http.post<ChatResponse>('/api/chat', { message, sessionId });
  }

  getBriefings(): Observable<DailyBriefing[]> {
    return this.http.get<DailyBriefing[]>('/api/briefings');
  }

  runBriefingNow(): Observable<DailyBriefing> {
    return this.http.post<DailyBriefing>('/api/briefings/run', {});
  }

  getWatchlists(): Observable<ShoppingWatchlist[]> {
    return this.http.get<ShoppingWatchlist[]>('/api/watchlists');
  }

  createWatchlist(payload: {
    itemQuery: string;
    conditionType: 'new' | 'refurbished' | 'any';
    minPrice?: number | null;
    maxPrice: number;
    currency: string;
  }): Observable<ShoppingWatchlist> {
    return this.http.post<ShoppingWatchlist>('/api/watchlists', payload);
  }

  toggleWatchlist(id: number, isActive: boolean): Observable<unknown> {
    return this.http.patch(`/api/watchlists/${id}`, { isActive });
  }

  deleteWatchlist(id: number): Observable<void> {
    return this.http.delete<void>(`/api/watchlists/${id}`);
  }

  getTrustedStores(): Observable<TrustedStore[]> {
    return this.http.get<TrustedStore[]>('/api/trusted-stores');
  }

  createTrustedStore(payload: {
    name: string;
    domain: string;
    country: string;
  }): Observable<TrustedStore> {
    return this.http.post<TrustedStore>('/api/trusted-stores', payload);
  }

  toggleTrustedStore(id: number, isActive: boolean): Observable<unknown> {
    return this.http.patch(`/api/trusted-stores/${id}`, { isActive });
  }

  deleteTrustedStore(id: number): Observable<void> {
    return this.http.delete<void>(`/api/trusted-stores/${id}`);
  }

  getDeals(): Observable<DealAlert[]> {
    return this.http.get<DealAlert[]>('/api/deals');
  }

  getPreferences(): Observable<UserPreferences> {
    return this.http.get<UserPreferences>('/api/preferences');
  }

  updatePreferences(payload: {
    briefingTime: string;
    timezone: string;
    newsTopics: string[];
    aiLevel: 'beginner' | 'intermediate' | 'advanced';
  }): Observable<UserPreferences> {
    return this.http.put<UserPreferences>('/api/preferences', payload);
  }

  getLogs(): Observable<AgentLog[]> {
    return this.http.get<AgentLog[]>('/api/logs');
  }

  getGoogleStatus(): Observable<GoogleConnectionStatus> {
    return this.http.get<GoogleConnectionStatus>('/api/auth/google/status');
  }

  disconnectGoogle(): Observable<{ connected: boolean }> {
    return this.http.post<{ connected: boolean }>('/api/auth/google/disconnect', {});
  }
}
