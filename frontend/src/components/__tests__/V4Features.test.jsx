import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NotificationBell from '../NotificationBell';
import TemplatePickerModal from '../TemplatePickerModal';
import AnalyticsDashboard from '../AnalyticsDashboard';
import TaskPanel from '../TaskPanel';
import KanbanBoardModal from '../KanbanBoardModal';
import { setAuthToken, clearAuthToken } from '../../utils/api';

describe('CollabBoard AI V4.0 Frontend Components', () => {
  beforeEach(() => {
    clearAuthToken();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('NotificationBell displays unread count, handles live socket bridge notifications, marks read, and navigates', async () => {
    setAuthToken('jwt-token');
    const onNavigateBoard = vi.fn();

    const serverNotifs = [
      {
        id: 10,
        type: 'BOARD_SHARED',
        message: 'Alice shared "Sprint Board" with you as EDITOR',
        boardId: 7,
        isRead: false,
        createdAt: '2026-12-23T10:00:00.000Z',
        board: { id: 7, name: 'Sprint Board' }
      }
    ];
    let liveReceived = false;

    const fetchMock = vi.fn(async (url, opts = {}) => {
      if (url.startsWith('/api/notifications?')) {
        const list = liveReceived
          ? [
              {
                id: 11,
                type: 'TASK_ASSIGNED',
                message: 'Bob assigned you "Ship Kanban"',
                boardId: 9,
                taskId: 55,
                isRead: false,
                createdAt: '2026-12-23T10:05:00.000Z',
                board: { id: 9, name: 'Release Board' }
              },
              ...serverNotifs
            ]
          : serverNotifs;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            unreadCount: list.filter((n) => !n.isRead).length,
            notifications: list
          })
        };
      }
      if (url === '/api/notifications/10/read' && opts.method === 'PATCH') {
        serverNotifs[0].isRead = true;
        return {
          ok: true,
          status: 200,
          json: async () => ({ notification: { id: 10, isRead: true }, unreadCount: liveReceived ? 1 : 0 })
        };
      }
      if (url === '/api/notifications/read-all' && opts.method === 'PATCH') {
        serverNotifs[0].isRead = true;
        return {
          ok: true,
          status: 200,
          json: async () => ({ updatedCount: 1, unreadCount: 0 })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<NotificationBell onNavigateBoard={onNavigateBoard} />);

    await waitFor(() => {
      expect(screen.getByTestId('notification-unread-badge')).toHaveTextContent('1');
    });

    // Live Socket notification event increments badge and prepends item
    act(() => {
      liveReceived = true;
      window.dispatchEvent(
        new CustomEvent('collabboard:notification', {
          detail: {
            unreadCount: 2,
            notification: {
              id: 11,
              type: 'TASK_ASSIGNED',
              message: 'Bob assigned you "Ship Kanban"',
              boardId: 9,
              taskId: 55,
              isRead: false,
              createdAt: '2026-12-23T10:05:00.000Z',
              board: { id: 9, name: 'Release Board' }
            }
          }
        })
      );
    });

    expect(screen.getByTestId('notification-unread-badge')).toHaveTextContent('2');

    // Open dropdown and verify both items
    fireEvent.click(screen.getByRole('button', { name: /notifications/i }));
    await waitFor(() => {
      expect(screen.getByTestId('notification-dropdown')).toBeInTheDocument();
      expect(screen.getByText(/Alice shared "Sprint Board"/i)).toBeInTheDocument();
      expect(screen.getByText(/Bob assigned you "Ship Kanban"/i)).toBeInTheDocument();
    });

    // Clicking first notification marks it read and navigates
    fireEvent.click(screen.getByText(/Alice shared "Sprint Board"/i));
    await waitFor(() => {
      expect(onNavigateBoard).toHaveBeenCalledWith(7, null);
    });

    // Reopen and click Mark all read (1 unread remaining -> badge clears)
    fireEvent.click(screen.getByRole('button', { name: /notifications/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /mark all read/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /mark all read/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('notification-unread-badge')).not.toBeInTheDocument();
    });
  });

  it('TemplatePickerModal displays templates, shows previews, and creates board from template', async () => {
    setAuthToken('jwt-token');
    const onBoardCreated = vi.fn();

    const templatesPayload = [
      {
        id: 'project-planning',
        name: 'Project Planning',
        category: 'Management',
        description: 'Goals and milestones.',
        defaultBoardName: 'Project Plan',
        preview: {
          shapesCount: 5,
          notesCount: 1,
          tasksCount: 1,
          notes: [{ id: 'n1', text: 'Success Criteria', color: '#bae6fd' }],
          tasks: [{ title: 'Scope kickoff', status: 'TODO', priority: 'HIGH' }]
        }
      },
      {
        id: 'study-planner',
        name: 'Study Planner',
        category: 'Education',
        description: 'Modules and labs.',
        defaultBoardName: 'Weekly Study Plan',
        preview: {
          shapesCount: 3,
          notesCount: 1,
          tasksCount: 1,
          notes: [{ id: 'n2', text: 'Flashcards & labs', color: '#bbf7d0' }],
          tasks: [{ title: 'Practice quiz', status: 'IN_PROGRESS', priority: 'MEDIUM' }]
        }
      }
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, opts = {}) => {
        if (url === '/api/templates') {
          return { ok: true, status: 200, json: async () => ({ templates: templatesPayload }) };
        }
        if (url === '/api/boards/from-template' && opts.method === 'POST') {
          const body = JSON.parse(opts.body);
          expect(body).toEqual({ templateId: 'study-planner', name: 'Finals Prep' });
          return {
            ok: true,
            status: 201,
            json: async () => ({ id: 88, name: 'Finals Prep', role: 'OWNER', tasks: [] })
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    render(<TemplatePickerModal isOpen onClose={vi.fn()} onBoardCreated={onBoardCreated} />);

    await waitFor(() => {
      expect(screen.getByTestId('template-option-study-planner')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('template-option-study-planner'));
    expect(screen.getByText('Flashcards & labs')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/board name/i), { target: { value: 'Finals Prep' } });
    fireEvent.click(screen.getByRole('button', { name: /create board from template/i }));

    await waitFor(() => {
      expect(onBoardCreated).toHaveBeenCalledWith(
        expect.objectContaining({ id: 88, name: 'Finals Prep' })
      );
    });
  });

  it('AnalyticsDashboard renders real database metrics, charts, and contributor breakdown', async () => {
    setAuthToken('jwt-token');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url === '/api/analytics') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              totalBoards: 4,
              ownedBoards: 3,
              sharedBoards: 1,
              totalTasks: 10,
              completedTasks: 6,
              inProgressTasks: 2,
              todoTasks: 2,
              pendingTasks: 4,
              overdueTasks: 1,
              completionPercentage: 60,
              activityOverTime: [
                { date: '2026-12-17', label: 'Dec 17', count: 1 },
                { date: '2026-12-18', label: 'Dec 18', count: 3 },
                { date: '2026-12-19', label: 'Dec 19', count: 0 },
                { date: '2026-12-20', label: 'Dec 20', count: 2 },
                { date: '2026-12-21', label: 'Dec 21', count: 4 },
                { date: '2026-12-22', label: 'Dec 22', count: 2 },
                { date: '2026-12-23', label: 'Dec 23', count: 5 }
              ],
              boardActivityStats: [
                { boardId: 1, boardName: 'Roadmap Q1', activityCount: 12, taskCount: 5, completedCount: 3 }
              ],
              memberContributions: [
                { userId: 1, name: 'Alice', activityCount: 9, assignedTasksCount: 4, completedAssignedCount: 3 }
              ]
            })
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    render(<AnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-boards')).toHaveTextContent('4');
    });

    expect(screen.getByTestId('kpi-total-tasks')).toHaveTextContent('10');
    expect(screen.getByTestId('kpi-completed-tasks')).toHaveTextContent('6');
    expect(screen.getByTestId('kpi-pending-tasks')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-overdue-tasks')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-completion-pct')).toHaveTextContent('60%');
    expect(screen.getByTestId('activity-over-time-chart')).toBeInTheDocument();
    expect(screen.getByTestId('board-activity-stats')).toHaveTextContent('Roadmap Q1');
    expect(screen.getByTestId('member-contributions-list')).toHaveTextContent('Alice');
  });

  it('TaskPanel supports filtering, overdue detection, Activity tab timeline, and KanbanBoardModal updates status', async () => {
    setAuthToken('jwt-token');
    const mockListeners = {};
    const mockSocket = {
      on: vi.fn((ev, cb) => {
        mockListeners[ev] = cb;
      }),
      off: vi.fn()
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url.startsWith('/api/boards/5/activity')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              activities: [
                {
                  id: 1,
                  actionType: 'TASK_CREATED',
                  description: 'Created task "Audit Auth"',
                  createdAt: '2026-12-23T09:00:00.000Z',
                  user: { id: 1, name: 'Alice' }
                }
              ],
              total: 1,
              hasMore: false
            })
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    const onUpdateTask = vi.fn();
    const tasks = [
      {
        id: 1,
        title: 'Audit Auth',
        status: 'TODO',
        priority: 'HIGH',
        assigneeId: 1,
        assignee: { id: 1, name: 'Alice' },
        dueDate: '2020-01-01T12:00:00.000Z'
      },
      {
        id: 2,
        title: 'Design UI',
        status: 'DONE',
        priority: 'LOW',
        assigneeId: null,
        dueDate: null
      }
    ];
    const members = [{ userId: 1, user: { id: 1, name: 'Alice' } }];

    render(
      <TaskPanel
        boardId={5}
        socket={mockSocket}
        members={members}
        tasks={tasks}
        filter="ALL"
        setFilter={vi.fn()}
        onAddTask={vi.fn()}
        onUpdateTask={onUpdateTask}
        onDeleteTask={vi.fn()}
        onOpenKanban={vi.fn()}
        isOpen
      />
    );

    expect(screen.getByTestId('task-progress-summary')).toHaveTextContent('1 done • 1 pending • 1 overdue');
    expect(screen.getByTestId('task-overdue-1')).toHaveTextContent('Overdue');

    fireEvent.change(screen.getByLabelText(/search tasks/i), { target: { value: 'Audit' } });
    expect(screen.getByText('Audit Auth')).toBeInTheDocument();
    expect(screen.queryByText('Design UI')).not.toBeInTheDocument();

    // Switch to Activity tab and verify Socket.io real-time activity append
    fireEvent.click(screen.getByTestId('activity-tab-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('activity-list')).toHaveTextContent('Created task "Audit Auth"');
    });

    act(() => {
      mockListeners['board:activity']({
        boardId: 5,
        activity: {
          id: 2,
          actionType: 'NOTE_CREATED',
          description: 'Added a sticky note',
          createdAt: '2026-12-23T09:10:00.000Z',
          user: { id: 1, name: 'Alice' }
        }
      });
    });
    expect(screen.getByTestId('activity-list')).toHaveTextContent('Added a sticky note');

    // KanbanBoardModal moves task to IN_PROGRESS
    render(
      <KanbanBoardModal
        isOpen
        onClose={vi.fn()}
        tasks={tasks}
        members={members}
        onUpdateTask={onUpdateTask}
        onAddTask={vi.fn()}
        onDeleteTask={vi.fn()}
      />
    );

    expect(screen.getByTestId('kanban-col-TODO')).toHaveTextContent('Audit Auth');
    fireEvent.change(screen.getByLabelText('Move task Audit Auth status'), {
      target: { value: 'IN_PROGRESS' }
    });
    expect(onUpdateTask).toHaveBeenCalledWith(1, { status: 'IN_PROGRESS' });
  });
});
