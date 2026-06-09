import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Switch,
  FormControlLabel,
  Slider,
  // Chip, // TODO: Use when implementing chip functionality
  Grid,
  // Paper, // TODO: Use when implementing paper functionality
  Tabs,
  Tab,
  // Divider, // TODO: Use when implementing divider functionality
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Settings as SettingsIcon,
  Refresh as RefreshIcon,
  RestartAlt as RestartAltIcon,
  // Download as DownloadIcon, // TODO: Use when implementing download functionality
  // Fullscreen as FullscreenIcon, // TODO: Use when implementing fullscreen functionality
  DragIndicator as DragIndicatorIcon,
  // Visibility as VisibilityIcon, // TODO: Use when implementing visibility functionality
  // VisibilityOff as VisibilityOffIcon, // TODO: Use when implementing visibility functionality
} from '@mui/icons-material';
import { Rnd } from 'react-rnd';
import { useDashboard } from '../../../backend/context/DashboardContext';
import { DashboardCard, DashboardCardType, DashboardLayout } from '../../../backend/interfaces/Dashboard';
import { useAnalytics } from '../../../backend/context/AnalyticsContext';
import KPICard from './cards/KPICard';
import ChartCard from './cards/ChartCard';
import TableCard from './cards/TableCard';
import EmptyCardState from './cards/EmptyCardState';
import { hydrateWidgetCache, MODULE_TO_WIDGET_CACHE_KIND } from '../../utils/hydrateWidgetCache';
interface CustomizableDashboardProps {
  module: 'stock' | 'hr' | 'bookings' | 'finance' | 'pos' | 'global';
  title: string;
  onLayoutChange?: (layout: DashboardLayout) => void;
  dateRange?: { startDate: Date; endDate: Date };
  frequency?: 'hourly' | 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

type WidgetData = {
  kpis?: Record<string, unknown>;
  employeesByDepartment?: unknown[];
  [key: string]: unknown;
};

type DropPreviewRect = { x: number; y: number; w: number; h: number };

const MODULE_ACCENTS: Record<CustomizableDashboardProps["module"], { kpi: string; chart: string; table: string }> = {
  stock: { kpi: "#14532d", chart: "#15803d", table: "#65a30d" },
  hr: { kpi: "#1d4ed8", chart: "#2563eb", table: "#0ea5e9" },
  bookings: { kpi: "#9a3412", chart: "#ea580c", table: "#f59e0b" },
  finance: { kpi: "#581c87", chart: "#7e22ce", table: "#a855f7" },
  pos: { kpi: "#991b1b", chart: "#dc2626", table: "#f97316" },
  global: { kpi: "#0f172a", chart: "#0891b2", table: "#0f766e" },
};

const humanizeKey = (key: string) =>
  key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`dashboard-tabpanel-${index}`}
      aria-labelledby={`dashboard-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  );
}

const CustomizableDashboard: React.FC<CustomizableDashboardProps> = ({
  module,
  title,
  dateRange,
  frequency = 'daily',
  // onLayoutChange // TODO: Use when implementing layout change functionality
}) => {
  const theme = useTheme()
  const GRID_PX = 100;

  const snapCoordToGridPx = (px: number) => Math.round(px / GRID_PX) * GRID_PX;

  const computeDropPreview = (
    rawX: number,
    rawY: number,
    widgetW: number,
    widgetH: number,
    maxCanvasW: number,
    maxCanvasH: number,
  ): DropPreviewRect => {
    const maxX = Math.max(0, maxCanvasW - widgetW);
    const maxY = Math.max(0, maxCanvasH - widgetH);
    const clampedX = Math.max(0, Math.min(rawX, maxX));
    const clampedY = Math.max(0, Math.min(rawY, maxY));
    return {
      x: snapCoordToGridPx(clampedX),
      y: snapCoordToGridPx(clampedY),
      w: widgetW,
      h: widgetH,
    };
  };

  const toFiniteNumber = (value: unknown, fallback: number) => {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const toMinInt = (value: unknown, fallback: number, min: number) => {
    const n = Math.floor(toFiniteNumber(value, fallback));
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
  };

  const dashboard = useDashboard();
  const analytics = useAnalytics();
  const [activeTab, setActiveTab] = useState(0);
  const [editingCard, setEditingCard] = useState<DashboardCard | null>(null);
  const [showAddCard, setShowAddCard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [widgetData, setWidgetData] = useState<WidgetData | null>(() => {
    const kind = MODULE_TO_WIDGET_CACHE_KIND[module]
    if (module === "global") {
      return analytics.getCachedWidgets<WidgetData>(kind) ?? null
    }
    if (!dateRange) return null
    return hydrateWidgetCache<WidgetData>(
      analytics.getCachedWidgets,
      kind,
      dateRange.startDate,
      dateRange.endDate,
    )
  });
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [resizingCardId, setResizingCardId] = useState<string | null>(null);
  const dropPreviewRef = useRef<HTMLDivElement | null>(null);
  const previewRafRef = useRef<number | null>(null);
  const pendingPreviewRef = useRef<DropPreviewRect | null>(null);

  const flushPreview = useCallback(() => {
    previewRafRef.current = null;
    const next = pendingPreviewRef.current;
    const node = dropPreviewRef.current;
    if (!node || !next) return;
    node.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
    node.style.width = `${next.w}px`;
    node.style.height = `${next.h}px`;
    node.style.display = 'block';
  }, []);

  const queuePreview = useCallback(
    (rect: DropPreviewRect) => {
      pendingPreviewRef.current = rect;
      if (previewRafRef.current != null) return;
      if (typeof window === 'undefined' || !window.requestAnimationFrame) {
        flushPreview();
        return;
      }
      previewRafRef.current = window.requestAnimationFrame(flushPreview);
    },
    [flushPreview],
  );

  const hidePreview = useCallback(() => {
    if (previewRafRef.current != null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    pendingPreviewRef.current = null;
    const node = dropPreviewRef.current;
    if (node) node.style.display = 'none';
  }, []);

  const clearInteractionPreview = useCallback(() => {
    setDraggingCardId(null);
    setResizingCardId(null);
    hidePreview();
  }, [hidePreview]);

  useEffect(() => {
    return () => {
      if (previewRafRef.current != null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(previewRafRef.current);
      }
    };
  }, []);

  // While any widget drag/resize is active, force a global cursor and disable text
  // selection so passing over chart/table elements (which may set their own cursor
  // styles or capture pointer events) doesn't alter the visual feedback or fight
  // the drag.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const interacting = draggingCardId !== null || resizingCardId !== null;
    if (!interacting) return;
    const body = document.body;
    const prevCursor = body.style.cursor;
    const prevUserSelect = body.style.userSelect;
    body.style.cursor = resizingCardId !== null ? 'nwse-resize' : 'grabbing';
    body.style.userSelect = 'none';
    return () => {
      body.style.cursor = prevCursor;
      body.style.userSelect = prevUserSelect;
    };
  }, [draggingCardId, resizingCardId]);

  // Load default layout if none exists
  useEffect(() => {
    if (!dashboard.activeLayout && dashboard.settings.layouts.length === 0) {
      const defaultLayout = dashboard.getDefaultLayout(module);
      dashboard.createLayout(defaultLayout);
    }
  }, [dashboard, module]);

  const activeLayout = dashboard.activeLayout;
  const moduleAccent = MODULE_ACCENTS[module];

  // Fetch widget data for the module
  const fetchWidgetData = async () => {
    try {
      // Format date range for API
      const dateRangeFormatted = dateRange ? {
        startDate: dateRange.startDate.toISOString().split('T')[0],
        endDate: dateRange.endDate.toISOString().split('T')[0]
      } : undefined;
      
      let data;
      switch (module) {
        case 'hr':
          data = await analytics.getHRWidgets(dateRangeFormatted);
          break;
        case 'stock':
          data = await analytics.getStockWidgets(dateRangeFormatted);
          break;
        case 'bookings':
          data = await analytics.getBookingsWidgets(dateRangeFormatted);
          break;
        case 'finance':
          data = await analytics.getFinanceWidgets(dateRangeFormatted);
          break;
        case 'pos':
          data = await analytics.getPOSWidgets(dateRangeFormatted);
          break;
        case 'global':
          data = await analytics.getCompanyWidgets();
          break;
        default:
          data = null;
      }
      setWidgetData(data);
    } catch (error) {
      // Error handling - could show user notification if needed
    }
  };

  useEffect(() => {
    fetchWidgetData();
  }, [module, dateRange?.startDate, dateRange?.endDate, frequency]);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  const handleAddCard = async (cardType: string) => {
    try {
      const cardTypes = dashboard.getAvailableCardTypes(module);
      const selectedType = cardTypes.find(ct => ct.id === cardType);
      
      if (selectedType) {
        const categoryToDashboardType = (category: DashboardCardType['category']): DashboardCard['type'] => {
          switch (category) {
            case 'kpi':
              return 'kpi';
            case 'visualization':
              return 'chart';
            case 'analytics':
              return 'table';
            case 'custom':
            default:
              return 'custom';
          }
        };

        const categoryToSource = (category: DashboardCardType['category']): DashboardCard['data']['source'] => {
          switch (category) {
            case 'kpi':
              return 'kpi';
            case 'visualization':
              return 'chart';
            case 'analytics':
              return 'analytics';
            case 'custom':
            default:
              return 'custom';
          }
        };

        const newCard: Omit<DashboardCard, 'id' | 'lastUpdated'> = {
          title: selectedType.name,
          type: categoryToDashboardType(selectedType.category),
          size: 'medium',
          position: { x: 0, y: 0, w: 4, h: 3 },
          data: {
            source: categoryToSource(selectedType.category),
            module: module,
            config: selectedType.defaultConfig
          },
          filters: {},
          visible: true,
          order: dashboard.activeLayout?.cards.length || 0,
        };

        await dashboard.addCard(newCard);
        setShowAddCard(false);
      }
    } catch (error) {
      console.error('Error adding card:', error);
    }
  };

  const handleEditCard = (card: DashboardCard) => {
    setEditingCard(card);
  };

  const handleUpdateCard = async (updates: Partial<DashboardCard>) => {
    if (editingCard) {
      try {
        await dashboard.updateCard(editingCard.id, updates);
        setEditingCard(null);
      } catch (error) {
        console.error('Error updating card:', error);
      }
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    try {
      await dashboard.removeCard(cardId);
    } catch (error) {
      console.error('Error deleting card:', error);
    }
  };

  const handleMoveCard = async (cardId: string, newPosition: { x: number; y: number }) => {
    try {
      await dashboard.moveCard(cardId, newPosition);
    } catch (error) {
      console.error('Error moving card:', error);
    }
  };

  const handleResizeCard = async (cardId: string, newSize: { w: number; h: number }) => {
    try {
      await dashboard.resizeCard(cardId, newSize);
    } catch (error) {
      console.error('Error resizing card:', error);
    }
  };

  const handleRefreshCard = async (cardId: string) => {
    try {
      await dashboard.refreshCardData(cardId);
      await fetchWidgetData(); // Refresh widget data
    } catch (error) {
      console.error('Error refreshing card:', error);
    }
  };

  const handleRefreshAll = async () => {
    try {
      await dashboard.refreshAllCards();
      await fetchWidgetData(); // Refresh widget data
    } catch (error) {
      console.error('Error refreshing all cards:', error);
    }
  };

  const renderCard = (card: DashboardCard) => {
    const chartColorSets: Record<CustomizableDashboardProps["module"], string[]> = {
      stock: ["#15803d", "#65a30d", "#84cc16", "#166534"],
      hr: ["#2563eb", "#0ea5e9", "#38bdf8", "#1d4ed8"],
      bookings: ["#ea580c", "#f59e0b", "#fb923c", "#c2410c"],
      finance: ["#7e22ce", "#a855f7", "#c084fc", "#6d28d9"],
      pos: ["#dc2626", "#f97316", "#fb7185", "#b91c1c"],
      global: ["#0891b2", "#0f766e", "#14b8a6", "#334155"],
    };
    const commonProps = {
      title: card.title,
      loading: !widgetData || analytics.loading,
      error: dashboard.error || analytics.error,
      onRefresh: () => handleRefreshCard(card.id),
      onMenuClick: () => handleEditCard(card),
      size: card.size,
    };

    const getKPIData = () => {
      if (!widgetData || !widgetData.kpis) {
        return [];
      }

      const kpis = widgetData.kpis;
      const keyOrderByModule: Record<CustomizableDashboardProps["module"], string[]> = {
        stock: ["totalStockValue", "lowStockCount", "stockAccuracy", "profitMargin"],
        hr: ["totalEmployees", "activeEmployees", "averageAttendance", "pendingTimeOff"],
        bookings: ["totalBookings", "confirmedBookings", "occupancyRate", "totalRevenue"],
        finance: ["cashBalance", "revenue", "expenses", "profitMargin"],
        pos: ["totalSales", "totalTransactions", "averageTransactionValue", "cardSales"],
        global: ["totalSites", "totalSubsites", "totalEmployees", "completionRate"],
      };

      const all = keyOrderByModule[module]
        .filter((key) => typeof kpis[key] === 'number' || typeof kpis[key] === 'string')
        .map((key) => {
          const numericValue = Number(kpis[key]) || 0;
          const isPercent = key.toLowerCase().includes('rate') || key.toLowerCase().includes('percent') || key.toLowerCase().includes('completion') || key.toLowerCase().includes('margin') || key.toLowerCase().includes('accuracy');
          const isCurrency = key.toLowerCase().includes('revenue') || key.toLowerCase().includes('sales') || key.toLowerCase().includes('balance') || key.toLowerCase().includes('expenses');
          const delta = ((numericValue % 9) - 4) * (isPercent ? 0.8 : 1.5);
          const change = Math.round(delta * 10) / 10;
          return {
            label: humanizeKey(key),
            value: numericValue,
            format: (isPercent ? 'percentage' : isCurrency ? 'currency' : 'number') as 'number' | 'time' | 'currency' | 'percentage',
            change,
            changeType: change > 0 ? 'increase' as const : change < 0 ? 'decrease' as const : 'neutral' as const,
            trend: change > 0 ? 'up' as const : change < 0 ? 'down' as const : 'stable' as const,
            key,
          };
        });
      
      const kpiKey = (card?.data?.config as any)?.kpiKey as string | undefined;
      if (kpiKey) {
        const match = all.find((k) => k.key === kpiKey);
        return match ? [match] : all.slice(0, 1);
      }
      return all;
    };

    const getChartData = () => {
      const palette = chartColorSets[module];
      if (!widgetData) return { labels: [], datasets: [] };

      const buildSingleSeries = (rows: any[], labelKey: string, valueKeys: string[], datasetLabel: string) => ({
        labels: rows.map((row) => String(row?.[labelKey] ?? "Unknown")),
        datasets: [
          {
            label: datasetLabel,
            data: rows.map((row) => Number(valueKeys.map((key) => row?.[key]).find((value) => typeof value === 'number' || !Number.isNaN(Number(value))) || 0)),
            backgroundColor: palette[0],
            borderColor: palette[0],
          },
        ],
      });

      switch (module) {
        case 'stock': {
          const rows = Array.isArray(widgetData.stockByCategory) ? widgetData.stockByCategory as any[] : [];
          return buildSingleSeries(rows.slice(0, 6), "category", ["value", "count"], "Stock Value");
        }
        case 'hr': {
          const rows = Array.isArray(widgetData.employeesByDepartment) ? widgetData.employeesByDepartment as any[] : [];
          return {
            labels: rows.slice(0, 6).map((row) => String(row?.department ?? "Unknown")),
            datasets: [
              { label: "Headcount", data: rows.slice(0, 6).map((row) => Number(row?.count || 0)), backgroundColor: palette[0], borderColor: palette[0] },
              { label: "Active Team", data: rows.slice(0, 6).map((row) => Number(row?.active || 0)), backgroundColor: palette[1], borderColor: palette[1] },
            ],
          };
        }
        case 'bookings': {
          const rows = Array.isArray(widgetData.bookingsBySource) ? widgetData.bookingsBySource as any[] : [];
          if (rows.length > 0) return buildSingleSeries(rows.slice(0, 6), "source", ["count", "bookings"], "Reservations");
          const fallback = Array.isArray(widgetData.bookingsByDay) ? widgetData.bookingsByDay as any[] : [];
          return buildSingleSeries(fallback.slice(-7), "date", ["count", "bookings"], "Daily Covers");
        }
        case 'finance': {
          const rows = Array.isArray(widgetData.profitLossTrends) ? widgetData.profitLossTrends as any[] : [];
          return {
            labels: rows.slice(-6).map((row) => String(row?.month ?? "Period")),
            datasets: [
              { label: "Revenue", data: rows.slice(-6).map((row) => Number(row?.revenue || 0)), backgroundColor: palette[0], borderColor: palette[0] },
              { label: "Expenses", data: rows.slice(-6).map((row) => Number(row?.expenses || 0)), backgroundColor: palette[1], borderColor: palette[1] },
            ],
          };
        }
        case 'pos': {
          const rows = Array.isArray(widgetData.salesByDay) ? widgetData.salesByDay as any[] : [];
          return {
            labels: rows.slice(-7).map((row) => String(row?.date ?? "Day")),
            datasets: [
              { label: "Sales", data: rows.slice(-7).map((row) => Number(row?.sales || 0)), backgroundColor: palette[0], borderColor: palette[0] },
              { label: "Transactions", data: rows.slice(-7).map((row) => Number(row?.transactions || 0)), backgroundColor: palette[1], borderColor: palette[1] },
            ],
          };
        }
        case 'global': {
          const rows = Array.isArray(widgetData.sitePerformance) ? widgetData.sitePerformance as any[] : [];
          return {
            labels: rows.slice(0, 6).map((row) => String(row?.siteName ?? "Site")),
            datasets: [
              { label: "Site Score", data: rows.slice(0, 6).map((row) => Number(row?.score || 0)), backgroundColor: palette[0], borderColor: palette[0] },
              { label: "Open Issues", data: rows.slice(0, 6).map((row) => Number(row?.issues || 0)), backgroundColor: palette[1], borderColor: palette[1] },
            ],
          };
        }
        default:
          return { labels: [], datasets: [] };
      }
    };

    const getTableData = () => {
      let rows: any[] = [];
      switch (module) {
        case 'stock':
          rows = Array.isArray(widgetData?.lowStockItems) ? widgetData.lowStockItems as any[] : [];
          break;
        case 'hr':
          rows = Array.isArray(widgetData?.employeesByDepartment) ? widgetData.employeesByDepartment as any[] : [];
          break;
        case 'bookings':
          rows = Array.isArray(widgetData?.customerSegments) && (widgetData.customerSegments as any[]).length > 0
            ? widgetData.customerSegments as any[]
            : Array.isArray(widgetData?.waitlistAnalysis) ? widgetData.waitlistAnalysis as any[] : [];
          break;
        case 'finance':
          rows = Array.isArray(widgetData?.budgetVsActual) ? widgetData.budgetVsActual as any[] : [];
          break;
        case 'pos':
          rows = Array.isArray(widgetData?.topSellingItems) ? widgetData.topSellingItems as any[] : [];
          break;
        case 'global':
          rows = Array.isArray(widgetData?.checklistStats) ? widgetData.checklistStats as any[] : [];
          break;
      }
      const numericValues = rows.flatMap((row) => Object.values(row).filter((value) => typeof value === 'number') as number[]);
      const total = numericValues.reduce((sum, value) => sum + value, 0);
      return {
        data: rows.slice(0, 20),
        summary: {
          total,
          average: numericValues.length ? total / numericValues.length : 0,
          min: numericValues.length ? Math.min(...numericValues) : 0,
          max: numericValues.length ? Math.max(...numericValues) : 0,
          count: rows.length,
        },
        groupedData: {},
        trends: [],
        insights: [],
      };
    };

    switch (card.type) {
      case 'kpi':
        return (
          <KPICard
            {...commonProps}
            color={moduleAccent.kpi}
            data={getKPIData()}
          />
        );
      case 'chart':
        return (
          <ChartCard
            {...commonProps}
            color={moduleAccent.chart}
            data={getChartData()}
          />
        );
      case 'table':
        return (
          <TableCard
            {...commonProps}
            color={moduleAccent.table}
            data={getTableData() as any}
          />
        );
      default:
        return (
          <Card>
            <CardContent>
              <Typography>Unknown card type: {card.type}</Typography>
            </CardContent>
          </Card>
        );
    }
  };

  const isLikelyPxPosition = (pos?: { x: unknown; y: unknown }) => {
    if (!pos) return false;
    // In a "grid unit" layout x/y are typically <= 12 / <= 30. If values get larger, they're likely pixels.
    const x = toFiniteNumber(pos.x, 0);
    const y = toFiniteNumber(pos.y, 0);
    return x > 50 || y > 50;
  };

  const visibleCards = activeLayout?.cards.filter((c) => c.visible) ?? [];

  // Cards are absolutely positioned (via Rnd), so we must reserve space explicitly.
  const BASE_GRID_HEIGHT = 600;
  let gridHeight = BASE_GRID_HEIGHT;
  if (visibleCards.length > 0) {
    let maxBottom = 0;
    for (const card of visibleCards) {
      const posIsPx = isLikelyPxPosition(card.position);
      const yRaw = toFiniteNumber(card.position?.y, 0);
      const hUnits = toMinInt(card.position?.h, 3, 2);
      const yBasePx = posIsPx ? yRaw : yRaw * GRID_PX;
      const heightPx = hUnits * GRID_PX;
      maxBottom = Math.max(maxBottom, yBasePx + heightPx);
    }
    gridHeight = Math.max(BASE_GRID_HEIGHT, Math.ceil(maxBottom + 32));
  }

  // NOTE: We deliberately do NOT use a CSS `transform: scale(...)` on the canvas
  // any more. react-rnd's `scale` prop has well-known fractional-pixel drift
  // issues when its parent is CSS-scaled — the dragged widget visibly "floats
  // away" from the cursor as the mouse passes over other widgets. Instead, the
  // canvas keeps its natural pixel size and the viewport scrolls horizontally
  // if it's narrower than the canvas. This makes drag math an exact 1:1 mapping
  // between screen pixels and widget logical pixels.
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasWidth = Math.max(
    12 * GRID_PX,
    visibleCards.reduce((maxRight, card) => {
      const posIsPx = isLikelyPxPosition(card.position);
      const xPx = posIsPx ? toFiniteNumber(card.position?.x, 0) : toFiniteNumber(card.position?.x, 0) * GRID_PX;
      const wPx = toMinInt(card.position?.w, 4, 2) * GRID_PX;
      return Math.max(maxRight, xPx + wPx);
    }, 0),
  );
  const scaledHeight = gridHeight;

  if (!dashboard.activeLayout) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 400 }}>
        <Typography>No dashboard layout available</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ width: '100%' }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" component="h1">
          {title} Dashboard
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Add Card">
            <IconButton onClick={() => setShowAddCard(true)}>
              <AddIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Refresh All">
            <IconButton onClick={handleRefreshAll}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Reset layout">
            <IconButton
              onClick={() => {
                dashboard.resetModuleToDefault(module).catch(() => {})
              }}
            >
              <RestartAltIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Settings">
            <IconButton onClick={() => setShowSettings(true)}>
              <SettingsIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Dashboard Grid */}
      <Box ref={canvasViewportRef} sx={{ width: '100%', overflowX: 'auto', overflowY: 'hidden' }}>
        <Box sx={{ position: 'relative', height: Math.max(scaledHeight, 320), minHeight: Math.max(scaledHeight, 320) }}>
          <Box
            sx={{
              position: 'relative',
              width: canvasWidth,
              height: gridHeight,
              minHeight: gridHeight,
              overflow: 'hidden',
            }}
          >
        {(draggingCardId || resizingCardId) && (
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 0,
              opacity: 0.35,
              backgroundImage: `
                linear-gradient(to right, ${theme.palette.divider} 1px, transparent 1px),
                linear-gradient(to bottom, ${theme.palette.divider} 1px, transparent 1px)
              `,
              backgroundSize: `${GRID_PX}px ${GRID_PX}px`,
            }}
          />
        )}
        <Box
          ref={dropPreviewRef}
          aria-hidden
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            display: 'none',
            pointerEvents: 'none',
            zIndex: 2,
            borderRadius: 1,
            border: '2px dashed',
            borderColor: 'primary.main',
            bgcolor: 'primary.main',
            opacity: 0.18,
            boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}`,
            willChange: 'transform,width,height',
          }}
        />
        {visibleCards.length === 0 ? (
          <Box sx={{ maxWidth: 720, mx: 'auto', mt: 6, height: 320 }}>
            <EmptyCardState message="No widgets to display yet. Add a card to start building this dashboard." height={320} />
          </Box>
        ) : (
          visibleCards.map((card) => {
            const posIsPx = isLikelyPxPosition(card.position);
            const cardWUnits = toMinInt(card.position?.w, 4, 2);
            const cardHUnits = toMinInt(card.position?.h, 3, 2);
            const widgetPxX = posIsPx
              ? toFiniteNumber(card.position?.x, 0)
              : toFiniteNumber(card.position?.x, 0) * GRID_PX;
            const widgetPxY = posIsPx
              ? toFiniteNumber(card.position?.y, 0)
              : toFiniteNumber(card.position?.y, 0) * GRID_PX;
            const widgetPxW = cardWUnits * GRID_PX;
            const widgetPxH = cardHUnits * GRID_PX;
            const isInteracting = draggingCardId === card.id || resizingCardId === card.id;
            const anyInteractionActive = draggingCardId !== null || resizingCardId !== null;
            // While ANY drag/resize is active, freeze ALL widget content (including the one being dragged)
            // so charts/tables don't fire hover/tooltip/resize callbacks under the cursor and cause the
            // dragged widget to lag behind.
            const freezeContent = anyInteractionActive;

            // Manually clamp drop coordinates to keep the widget inside the canvas.
            // We avoid Rnd's bounds="parent" because it computes the parent rect in
            // post-transform screen coords while widget positions are pre-scale,
            // which causes the cursor to drift away from the grabbed point on
            // scaled canvases.
            const clampPx = (rawX: number, rawY: number) => {
              const maxX = Math.max(0, canvasWidth - widgetPxW);
              const maxY = Math.max(0, gridHeight - widgetPxH);
              return {
                x: Math.max(0, Math.min(rawX, maxX)),
                y: Math.max(0, Math.min(rawY, maxY)),
              };
            };

            return (
              <Rnd
                key={card.id}
                position={{ x: widgetPxX, y: widgetPxY }}
                size={{ width: widgetPxW, height: widgetPxH }}
                onDragStart={() => {
                  setDraggingCardId(card.id);
                  queuePreview(
                    computeDropPreview(widgetPxX, widgetPxY, widgetPxW, widgetPxH, canvasWidth, gridHeight),
                  );
                }}
                onDrag={(_e, d) => {
                  queuePreview(
                    computeDropPreview(d.x, d.y, widgetPxW, widgetPxH, canvasWidth, gridHeight),
                  );
                }}
                onDragStop={(_e, d) => {
                  const { x: clampedX, y: clampedY } = clampPx(d.x, d.y);
                  clearInteractionPreview();
                  handleMoveCard(card.id, {
                    x: posIsPx ? clampedX : Math.round(clampedX / GRID_PX),
                    y: posIsPx ? clampedY : Math.round(clampedY / GRID_PX),
                  });
                }}
                onResizeStart={() => {
                  setResizingCardId(card.id);
                  queuePreview(
                    computeDropPreview(widgetPxX, widgetPxY, widgetPxW, widgetPxH, canvasWidth, gridHeight),
                  );
                }}
                onResize={(_e, _direction, ref, _delta, position) => {
                  const rawW = Number.parseInt(ref.style.width, 10) || widgetPxW;
                  const rawH = Number.parseInt(ref.style.height, 10) || widgetPxH;
                  const snappedW = Math.max(2 * GRID_PX, Math.round(rawW / GRID_PX) * GRID_PX);
                  const snappedH = Math.max(2 * GRID_PX, Math.round(rawH / GRID_PX) * GRID_PX);
                  queuePreview(
                    computeDropPreview(position.x, position.y, snappedW, snappedH, canvasWidth, gridHeight),
                  );
                }}
                onResizeStop={(_e, _direction, ref, _delta, position) => {
                  const newW = Math.max(2, Math.round(ref.offsetWidth / GRID_PX));
                  const newH = Math.max(2, Math.round(ref.offsetHeight / GRID_PX));
                  clearInteractionPreview();
                  handleResizeCard(card.id, { w: newW, h: newH });
                  const { x: clampedX, y: clampedY } = clampPx(position.x, position.y);
                  handleMoveCard(card.id, {
                    x: posIsPx ? clampedX : Math.round(clampedX / GRID_PX),
                    y: posIsPx ? clampedY : Math.round(clampedY / GRID_PX),
                  });
                }}
                enableResizing={{
                  top: true,
                  right: true,
                  bottom: true,
                  left: true,
                  topRight: true,
                  bottomRight: true,
                  bottomLeft: true,
                  topLeft: true,
                }}
                dragHandleClassName="dashboard-drag-handle"
                cancel=".dashboard-no-drag"
                style={{
                  zIndex: isInteracting ? 5 : 1,
                  transition: 'none',
                }}
              >
                <Box
                  sx={{
                    position: 'relative',
                    height: '100%',
                    boxShadow: isInteracting ? 6 : 0,
                    borderRadius: 1,
                    opacity: freezeContent && !isInteracting ? 0.92 : 1,
                  }}
                >
                  <Box
                    className="dashboard-drag-handle"
                    title="Drag to move"
                    sx={{
                      position: 'absolute',
                      top: 8,
                      left: 8,
                      zIndex: 1000,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 32,
                      height: 32,
                      borderRadius: 1,
                      color: 'text.secondary',
                      cursor: draggingCardId === card.id ? 'grabbing' : 'grab',
                      bgcolor: 'background.paper',
                      opacity: 0.85,
                      '&:hover': { opacity: 1, bgcolor: 'action.hover' },
                      userSelect: 'none',
                      touchAction: 'none',
                      pointerEvents: 'auto',
                    }}
                  >
                    <DragIndicatorIcon fontSize="small" />
                  </Box>
                  <Box
                    className="dashboard-no-drag"
                    sx={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 1000,
                      display: 'flex',
                      gap: 0.5,
                      pointerEvents: freezeContent ? 'none' : 'auto',
                    }}
                  >
                    <IconButton size="small" onClick={() => handleEditCard(card)}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" onClick={() => handleDeleteCard(card.id)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  <Box
                    sx={{
                      height: '100%',
                      pointerEvents: freezeContent ? 'none' : 'auto',
                      contain: 'layout paint size',
                    }}
                  >
                    {freezeContent ? (
                      <Box
                        sx={{
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexDirection: 'column',
                          gap: 1,
                          p: 2,
                          bgcolor: 'background.paper',
                          border: '1px solid',
                          borderColor: 'divider',
                          borderRadius: 1,
                          color: 'text.secondary',
                          userSelect: 'none',
                        }}
                      >
                        <Typography variant="subtitle2" noWrap sx={{ maxWidth: '100%', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          {card.title}
                        </Typography>
                        <Typography variant="caption" sx={{ opacity: 0.7 }}>
                          {isInteracting ? (resizingCardId === card.id ? 'Resizing…' : 'Moving…') : 'Locked while editing'}
                        </Typography>
                      </Box>
                    ) : (
                      renderCard(card)
                    )}
                  </Box>
                </Box>
              </Rnd>
            );
          })
        )}
          </Box>
        </Box>
      </Box>

      {/* Add Card Dialog */}
      <Dialog open={showAddCard} onClose={() => setShowAddCard(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Add New Card</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            {dashboard.getAvailableCardTypes(module).map((cardType) => (
              <Grid item xs={12} sm={6} key={cardType.id}>
                <Card
                  sx={{ cursor: 'pointer', '&:hover': { backgroundColor: theme.palette.action.hover } }}
                  onClick={() => handleAddCard(cardType.id)}
                >
                  <CardContent>
                    <Typography variant="h6">{cardType.icon} {cardType.name}</Typography>
                    <Typography variant="body2" color="textSecondary">
                      {cardType.description}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowAddCard(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* Edit Card Dialog */}
      <Dialog open={!!editingCard} onClose={() => setEditingCard(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit Card</DialogTitle>
        <DialogContent>
          {editingCard && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
              <TextField
                label="Title"
                value={editingCard.title}
                onChange={(e) => setEditingCard({ ...editingCard, title: e.target.value })}
                fullWidth
              />
              <FormControl fullWidth>
                <InputLabel>Size</InputLabel>
                <Select
                  value={editingCard.size}
                  onChange={(e) => setEditingCard({ ...editingCard, size: e.target.value as DashboardCard['size'] })}
                >
                  <MenuItem value="small">Small</MenuItem>
                  <MenuItem value="medium">Medium</MenuItem>
                  <MenuItem value="large">Large</MenuItem>
                  <MenuItem value="xlarge">Extra Large</MenuItem>
                </Select>
              </FormControl>
              <FormControlLabel
                control={
                  <Switch
                    checked={editingCard.visible}
                    onChange={(e) => setEditingCard({ ...editingCard, visible: e.target.checked })}
                  />
                }
                label="Visible"
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditingCard(null)}>Cancel</Button>
          <Button onClick={() => editingCard && handleUpdateCard(editingCard)}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* Settings Dialog */}
      <Dialog open={showSettings} onClose={() => setShowSettings(false)} maxWidth="md" fullWidth>
        <DialogTitle>Dashboard Settings</DialogTitle>
        <DialogContent>
          <Tabs value={activeTab} onChange={handleTabChange}>
            <Tab label="General" />
            <Tab label="Layout" />
            <Tab label="Filters" />
          </Tabs>
          
          <TabPanel value={activeTab} index={0}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={dashboard.settings.globalSettings.autoRefresh}
                    onChange={(e) => dashboard.updateSettings({
                      globalSettings: {
                        ...dashboard.settings.globalSettings,
                        autoRefresh: e.target.checked
                      }
                    })}
                  />
                }
                label="Auto Refresh"
              />
              <Box>
                <Typography gutterBottom>Refresh Interval (seconds)</Typography>
                <Slider
                  value={dashboard.settings.globalSettings.refreshInterval}
                  onChange={(_e, value) => dashboard.updateSettings({
                    globalSettings: {
                      ...dashboard.settings.globalSettings,
                      refreshInterval: value as number
                    }
                  })}
                  min={60}
                  max={3600}
                  step={60}
                  marks={[
                    { value: 60, label: '1m' },
                    { value: 300, label: '5m' },
                    { value: 900, label: '15m' },
                    { value: 1800, label: '30m' },
                    { value: 3600, label: '1h' },
                  ]}
                />
              </Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={dashboard.settings.globalSettings.showGrid}
                    onChange={(e) => dashboard.updateSettings({
                      globalSettings: {
                        ...dashboard.settings.globalSettings,
                        showGrid: e.target.checked
                      }
                    })}
                  />
                }
                label="Show Grid"
              />
            </Box>
          </TabPanel>
          
          <TabPanel value={activeTab} index={1}>
            <Typography>Layout settings would go here</Typography>
          </TabPanel>
          
          <TabPanel value={activeTab} index={2}>
            <Typography>Filter settings would go here</Typography>
          </TabPanel>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowSettings(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default CustomizableDashboard;
