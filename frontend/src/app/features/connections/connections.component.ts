import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import {
  AgentApiService,
  type GoogleConnectionStatus,
  type HealthStatus,
} from '../../core/agent-api.service';

@Component({
  selector: 'app-connections',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './connections.component.html',
  styleUrl: './connections.component.css',
})
export class ConnectionsComponent implements OnInit {
  private readonly api = inject(AgentApiService);

  readonly health = signal<HealthStatus | null>(null);
  readonly google = signal<GoogleConnectionStatus | null>(null);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.error.set(null);
    this.api.getHealth().subscribe({
      next: (data) => this.health.set(data),
      error: () => this.error.set('Backend server is unreachable on http://localhost:3000.'),
    });
    this.api.getGoogleStatus().subscribe({
      next: (data) => this.google.set(data),
      error: () => undefined,
    });
  }

  connectGoogle(): void {
    window.location.href = '/api/auth/google';
  }

  disconnectGoogle(): void {
    this.api.disconnectGoogle().subscribe({
      next: () => this.refresh(),
    });
  }
}
