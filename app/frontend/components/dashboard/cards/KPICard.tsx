import React from 'react';
import {
  Card,
  CardContent,
  Typography,
  Box,
  Chip,
  IconButton,
  Tooltip,
  CircularProgress,
  Alert,
  Grid,
  useTheme,
} from '@mui/material';
import {
  TrendingUp as TrendingUpIcon,
  TrendingDown as TrendingDownIcon,
  TrendingFlat as TrendingFlatIcon,
  Refresh as RefreshIcon,
  MoreVert as MoreVertIcon,
} from '@mui/icons-material';
import { KPIMetrics } from '../../../../backend/functions/Analytics';
import EmptyCardState from './EmptyCardState';

interface KPICardProps {
  title: string;
  data: KPIMetrics[];
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onMenuClick?: () => void;
  color?: string;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
}

const KPICard: React.FC<KPICardProps> = ({
  title,
  data,
  loading = false,
  error = null,
  onRefresh,
  onMenuClick,
  color,
  size = 'medium'
}) => {
  const theme = useTheme()
  const accentColor = color ?? theme.palette.primary.main
  const paperSx = {
    height: getCardHeight(),
    borderRadius: 3,
    border: `1px solid ${theme.palette.divider}`,
    boxShadow: "0 12px 28px rgba(15, 23, 42, 0.06)",
    background: `linear-gradient(180deg, ${theme.palette.background.paper} 0%, ${theme.palette.background.default} 140%)`,
    transition: "transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease",
    "&:hover": {
      transform: "translateY(-2px)",
      boxShadow: "0 18px 36px rgba(15, 23, 42, 0.09)",
      borderColor: theme.palette.action.selected,
    },
  } as const;

  const formatValue = (value: number, format: string) => {
    switch (format) {
      case 'currency':
        return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(value);
      case 'percentage':
        return `${value.toFixed(1)}%`;
      case 'time':
        return `${value} hours`;
      default:
        return value.toLocaleString();
    }
  };

  const getChangeColor = (changeType: string) => {
    switch (changeType) {
      case 'increase':
        return 'success';
      case 'decrease':
        return 'error';
      default:
        return 'default';
    }
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'up':
        return <TrendingUpIcon />;
      case 'down':
        return <TrendingDownIcon />;
      default:
        return <TrendingFlatIcon />;
    }
  };

  const getCardHeight = () => {
    switch (size) {
      case 'small':
        return 120;
      case 'large':
        return 200;
      default:
        return 160;
    }
  };

  const hasKpis = Array.isArray(data) && data.length > 0;

  if (error) {
    return (
      <Card sx={paperSx}>
        <CardContent>
          <Alert severity="error">{error}</Alert>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card sx={paperSx}>
        <CardContent sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
          <CircularProgress />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card sx={paperSx}>
      <CardContent>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: "text.secondary", fontWeight: 700, letterSpacing: 0.2 }}>
              {title}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Key metrics
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            {onRefresh && (
              <Tooltip title="Refresh">
                <IconButton size="small" onClick={onRefresh}>
                  <RefreshIcon />
                </IconButton>
              </Tooltip>
            )}
            {onMenuClick && (
              <Tooltip title="More options">
                <IconButton size="small" onClick={onMenuClick}>
                  <MoreVertIcon />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        </Box>

        {hasKpis ? (
          data.length === 1 ? (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 600 }}>
                  {data[0].label}
                </Typography>
                <Chip
                  label={`${data[0].change > 0 ? "+" : ""}${data[0].change}%`}
                  color={getChangeColor(data[0].changeType)}
                  size="small"
                  icon={getTrendIcon(data[0].trend)}
                  sx={{ "& .MuiChip-icon": { ml: 0.5 } }}
                />
              </Box>
              <Typography variant="h4" component="div" sx={{ fontWeight: 900, letterSpacing: -0.5 }}>
                {formatValue(data[0].value, data[0].format)}
              </Typography>
            </Box>
          ) : (
            <Grid container spacing={1.5}>
              {data.slice(0, 4).map((kpi, index) => (
                <Grid item xs={6} key={index}>
                  <Box
                    sx={{
                      borderRadius: 2.25,
                      border: `1px solid ${theme.palette.divider}`,
                      p: 1.25,
                      height: "100%",
                      backgroundColor: theme.palette.background.paper,
                    }}
                  >
                    <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
                      {kpi.label}
                    </Typography>
                    <Typography variant="h6" sx={{ mt: 0.5, fontWeight: 900, letterSpacing: -0.3 }}>
                      {formatValue(kpi.value, kpi.format)}
                    </Typography>
                    <Box sx={{ mt: 0.5 }}>
                      <Chip
                        label={`${kpi.change > 0 ? "+" : ""}${kpi.change}%`}
                        color={getChangeColor(kpi.changeType)}
                        size="small"
                        icon={getTrendIcon(kpi.trend)}
                      />
                    </Box>
                  </Box>
                </Grid>
              ))}
            </Grid>
          )
        ) : (
          <EmptyCardState message="No KPI data available" height={getCardHeight() - 72} />
        )}
      </CardContent>
    </Card>
  );
};

export default KPICard;
