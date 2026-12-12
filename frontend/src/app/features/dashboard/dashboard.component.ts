import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentApiService,
  type DailyBriefing,
} from '../../core/agent-api.service';

interface ChatMessage {
  role: 'user' | 'agent';
  text: string;
  toolsUsed?: string[];
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(AgentApiService);

  readonly briefings = signal<DailyBriefing[]>([]);
  readonly loadingBriefings = signal(false);
  readonly runningBriefing = signal(false);
  readonly briefingError = signal<string | null>(null);

  readonly messages = signal<ChatMessage[]>([
    {
      role: 'agent',
      text: 'Ask me about your unread emails, calendar events, Drive files, daily AI learning, or trusted-store shopping deals.',
    },
  ]);
  chatInput = '';
  readonly sendingChat = signal(false);

  ngOnInit(): void {
    this.loadBriefings();
  }

  loadBriefings(): void {
    this.loadingBriefings.set(true);
    this.briefingError.set(null);
    this.api.getBriefings().subscribe({
      next: (data) => {
        this.briefings.set(data);
        this.loadingBriefings.set(false);
      },
      error: (err) => {
        this.briefingError.set(err?.error?.error ?? 'Could not load briefings (is MySQL running?).');
        this.loadingBriefings.set(false);
      },
    });
  }

  runBriefingNow(): void {
    this.runningBriefing.set(true);
    this.briefingError.set(null);
    this.api.runBriefingNow().subscribe({
      next: (briefing) => {
        this.briefings.update((list) => [
          briefing,
          ...list.filter((b) => b.briefingDate !== briefing.briefingDate),
        ]);
        this.runningBriefing.set(false);
      },
      error: (err) => {
        this.briefingError.set(err?.error?.error ?? 'Failed to generate daily briefing.');
        this.runningBriefing.set(false);
      },
    });
  }

  sendChat(): void {
    const prompt = this.chatInput.trim();
    if (!prompt || this.sendingChat()) return;

    this.chatInput = '';
    this.messages.update((m) => [...m, { role: 'user', text: prompt }]);
    this.sendingChat.set(true);

    this.api.sendChat(prompt).subscribe({
      next: (res) => {
        this.messages.update((m) => [
          ...m,
          { role: 'agent', text: res.reply, toolsUsed: res.toolsUsed },
        ]);
        this.sendingChat.set(false);
      },
      error: (err) => {
        this.messages.update((m) => [
          ...m,
          {
            role: 'agent',
            text: `Error: ${err?.error?.error ?? 'Could not reach the backend agent.'}`,
          },
        ]);
        this.sendingChat.set(false);
      },
    });
  }
}
