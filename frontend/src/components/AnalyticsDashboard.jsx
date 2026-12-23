import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';

export default function AnalyticsDashboard({ refreshTrigger = 0 }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/analytics');
      if (!res.ok) {
        if (res.status === 404) {
          setAnalytics(null);
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Failed to load analytics (${res.status})`);
      }
      const data = await res.json();
      setAnalytics(data);
    } catch (err) {
      setError(err.message || 'Failed to load workspace analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics, refreshTrigger]);

  if (loading && !analytics) {
    return (
      <section className="analytics-section" data-testid="analytics-section">
        <div className="analytics-loading-card">
          <div className="spinner" />
          <p>Loading workspace analytics...</p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="analytics-section" data-testid="analytics-section">
        <div className="error-alert" role="alert">
          <span>Analytics unavailable: {error}</span>
          <button type="button" className="retry-btn" onClick={fetchAnalytics}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!analytics) {
    return null;
  }

  const dailyActivity = Array.isArray(analytics.activityOverTime) ? analytics.activityOverTime : [];
  const maxDailyCount = Math.max(1, ...dailyActivity.map((d) => d.count));

  return (
    <section className="analytics-section" data-testid="analytics-section" aria-labelledby="analytics-heading">
      <div className="analytics-section-header">
        <div>
          <h2 id="analytics-heading">Workspace Analytics</h2>
          <p className="analytics-subtitle">
            Live database metrics scoped to boards you own or collaborate on
          </p>
        </div>
        <button
          type="button"
          className="refresh-btn"
          onClick={fetchAnalytics}
          title="Refresh analytics"
        >
          ↻ Sync Metrics
        </button>
      </div>

      {/* KPI Metrics Row */}
      <div className="analytics-kpi-grid">
        <div className="analytics-kpi-card">
          <span className="kpi-label">Total Boards</span>
          <strong className="kpi-value" data-testid="kpi-total-boards">{analytics.totalBoards}</strong>
          <span className="kpi-meta">
            {analytics.ownedBoards} owned • {analytics.sharedBoards} shared
          </span>
        </div>

        <div className="analytics-kpi-card">
          <span className="kpi-label">Total Tasks</span>
          <strong className="kpi-value" data-testid="kpi-total-tasks">{analytics.totalTasks}</strong>
          <span className="kpi-meta">
            {analytics.inProgressTasks} in progress
          </span>
        </div>

        <div className="analytics-kpi-card kpi-teal">
          <span className="kpi-label">Completed</span>
          <strong className="kpi-value" data-testid="kpi-completed-tasks">{analytics.completedTasks}</strong>
          <span className="kpi-meta">Done tasks across boards</span>
        </div>

        <div className="analytics-kpi-card kpi-blue">
          <span className="kpi-label">Pending</span>
          <strong className="kpi-value" data-testid="kpi-pending-tasks">{analytics.pendingTasks}</strong>
          <span className="kpi-meta">To Do + In Progress</span>
        </div>

        <div className={`analytics-kpi-card ${analytics.overdueTasks > 0 ? 'kpi-danger' : ''}`}>
          <span className="kpi-label">Overdue</span>
          <strong className="kpi-value" data-testid="kpi-overdue-tasks">{analytics.overdueTasks}</strong>
          <span className="kpi-meta">Past due &amp; open</span>
        </div>

        <div className="analytics-kpi-card kpi-indigo">
          <span className="kpi-label">Completion Rate</span>
          <strong className="kpi-value" data-testid="kpi-completion-pct">{analytics.completionPercentage}%</strong>
          <div className="kpi-progress-track" aria-hidden="true">
            <div
              className="kpi-progress-fill"
              style={{ width: `${analytics.completionPercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* Charts & Breakdowns */}
      <div className="analytics-charts-grid">
        {/* 7-Day Activity Bar Chart */}
        <div className="analytics-panel-card">
          <h3>Activity Over Time (7 Days)</h3>
          {dailyActivity.every((d) => d.count === 0) ? (
            <p className="analytics-empty-msg">
              No board activity recorded yet over the past 7 days.
            </p>
          ) : (
            <div className="analytics-bar-chart" data-testid="activity-over-time-chart">
              {dailyActivity.map((day) => {
                const heightPct = Math.round((day.count / maxDailyCount) * 100);
                return (
                  <div key={day.date} className="chart-bar-col">
                    <span className="chart-bar-count">{day.count}</span>
                    <div className="chart-bar-track">
                      <div
                        className="chart-bar-fill"
                        style={{ height: `${Math.max(day.count > 0 ? 12 : 4, heightPct)}%` }}
                        title={`${day.label}: ${day.count} events`}
                      />
                    </div>
                    <span className="chart-bar-label">{day.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Board Activity Statistics */}
        <div className="analytics-panel-card">
          <h3>Board Activity &amp; Task Progress</h3>
          {(!analytics.boardActivityStats || analytics.boardActivityStats.length === 0) ? (
            <p className="analytics-empty-msg">Create or join a board to see per-board statistics.</p>
          ) : (
            <ul className="analytics-breakdown-list" data-testid="board-activity-stats">
              {analytics.boardActivityStats.map((b) => (
                <li key={b.boardId} className="analytics-breakdown-row">
                  <div className="breakdown-main">
                    <span className="breakdown-title">{b.boardName}</span>
                    <span className="breakdown-sub">
                      {b.completedCount}/{b.taskCount} tasks done
                    </span>
                  </div>
                  <span className="breakdown-metric-pill">
                    {b.activityCount} {b.activityCount === 1 ? 'event' : 'events'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Member Contributions */}
        <div className="analytics-panel-card">
          <h3>Member Contributions</h3>
          {(!analytics.memberContributions || analytics.memberContributions.length === 0) ? (
            <p className="analytics-empty-msg">Collaborator activity and task assignments will appear here.</p>
          ) : (
            <ul className="analytics-breakdown-list" data-testid="member-contributions-list">
              {analytics.memberContributions.map((m) => (
                <li key={m.userId} className="analytics-breakdown-row">
                  <div className="breakdown-main">
                    <span className="breakdown-title">{m.name}</span>
                    <span className="breakdown-sub">
                      {m.completedAssignedCount}/{m.assignedTasksCount} assigned tasks done
                    </span>
                  </div>
                  <span className="breakdown-metric-pill teal">
                    {m.activityCount} actions
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
