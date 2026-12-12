import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentApiService,
  type AgentLog,
} from '../../core/agent-api.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.css',
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(AgentApiService);

  briefingTime = '08:00';
  timezone = 'Asia/Kolkata';
  newsTopicsText = 'technology';
  aiLevel: 'beginner' | 'intermediate' | 'advanced' = 'beginner';

  readonly saving = signal(false);
  readonly savedMessage = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly logs = signal<AgentLog[]>([]);

  ngOnInit(): void {
    this.api.getPreferences().subscribe({
      next: (prefs) => {
        this.briefingTime = prefs.briefingTime;
        this.timezone = prefs.timezone;
        this.newsTopicsText = prefs.newsTopics.join(', ');
        this.aiLevel = prefs.aiLevel;
      },
    });
    this.loadLogs();
  }

  loadLogs(): void {
    this.api.getLogs().subscribe({
      next: (data) => this.logs.set(data),
      error: () => undefined,
    });
  }

  save(): void {
    const newsTopics = this.newsTopicsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (newsTopics.length === 0) return;

    this.saving.set(true);
    this.savedMessage.set(null);
    this.error.set(null);

    this.api
      .updatePreferences({
        briefingTime: this.briefingTime,
        timezone: this.timezone.trim() || 'Asia/Kolkata',
        newsTopics,
        aiLevel: this.aiLevel,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.savedMessage.set('Preferences saved and daily cron schedule updated.');
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.error ?? 'Failed to save preferences.');
        },
      });
  }
}
