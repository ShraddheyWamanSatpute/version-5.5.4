import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import {
  Box,
  Paper,
  IconButton,
  Typography,
  useTheme,
  useMediaQuery,
} from '@mui/material';
import {
  Close as CloseIcon,
  DragIndicator as DragIndicatorIcon,
  Fullscreen as FullscreenIcon,
  FullscreenExit as FullscreenExitIcon,
  Minimize as MinimizeIcon,
} from '@mui/icons-material';
import { createPortal } from 'react-dom';
import { ResizableBox } from 'react-resizable';
import 'react-resizable/css/styles.css';
import './ReusableModal.css';

interface ReusableModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  initialSize?: { width: number; height: number };
  minSize?: { width: number; height: number };
  maxSize?: { width: number; height: number };
  initialPosition?: { x: number; y: number };
  resizable?: boolean;
  draggable?: boolean;
  showMinimizeButton?: boolean;
  centerOnOpen?: boolean;
  zIndex?: number;
  className?: string;
  lockAspectRatio?: boolean;
  aspectRatio?: number;
  denseHeader?: boolean;
  showFullscreenButton?: boolean;
  resizeHandles?: Array<'se' | 'sw' | 'ne' | 'nw' | 's' | 'n' | 'e' | 'w'>;
}

const ReusableModal: React.FC<ReusableModalProps> = ({
  open,
  onClose,
  title,
  children,
  initialSize = { width: 400, height: 600 },
  minSize = { width: 300, height: 400 },
  maxSize = { width: 1200, height: 900 },
  initialPosition = { x: 100, y: 100 },
  resizable = true,
  draggable = true,
  showMinimizeButton = false,
  centerOnOpen = false,
  zIndex,
  className = '',
  lockAspectRatio = false,
  aspectRatio,
  denseHeader = false,
  showFullscreenButton = true,
  resizeHandles = ['se', 'sw', 'ne', 'nw', 's', 'n', 'e', 'w'],
}) => {
  const computeCenteredPosition = useCallback(
    (forSize: { width: number; height: number }) => {
      if (typeof window === 'undefined') {
        return initialPosition;
      }
      const w = window.innerWidth || 0;
      const h = window.innerHeight || 0;
      return {
        x: Math.max(16, Math.round((w - forSize.width) / 2)),
        y: Math.max(16, Math.round((h - forSize.height) / 2)),
      };
    },
    [initialPosition],
  );

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // Keep the windowed modal just under MUI's modal layer so portaled menus/popovers
  // (e.g. Select dropdowns) render above it instead of behind it.
  const effectiveZIndex = zIndex ?? Math.max(theme.zIndex.drawer + 1, theme.zIndex.modal - 1);
  
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [position, setPosition] = useState(() =>
    centerOnOpen ? computeCenteredPosition(initialSize) : initialPosition,
  );
  const [size, setSize] = useState(initialSize);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  
  const dragRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false)

  const getViewportConstrainedMaxSize = useCallback(() => {
    if (typeof window === 'undefined') return maxSize
    const margin = 24 // keep handles accessible and avoid edge jitter
    const vw = Math.max(1, window.innerWidth - margin * 2)
    const vh = Math.max(1, window.innerHeight - margin * 2)
    return {
      width: Math.max(minSize.width, Math.min(maxSize.width, vw)),
      height: Math.max(minSize.height, Math.min(maxSize.height, vh)),
    }
  }, [maxSize, minSize.height, minSize.width])

  const [viewportMaxSize, setViewportMaxSize] = useState(() => getViewportConstrainedMaxSize())
  const aspectRatioRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setViewportMaxSize(getViewportConstrainedMaxSize())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [getViewportConstrainedMaxSize])

  // Reset position and size when modal opens — layout effect so the first painted frame is already centered.
  useLayoutEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    if (centerOnOpen) {
      setPosition(computeCenteredPosition(initialSize));
    } else {
      setPosition(initialPosition);
    }
    const maxV = getViewportConstrainedMaxSize()
    setViewportMaxSize(maxV)
    setSize({
      width: Math.max(minSize.width, Math.min(maxV.width, initialSize.width)),
      height: Math.max(minSize.height, Math.min(maxV.height, initialSize.height)),
    });
    aspectRatioRef.current =
      lockAspectRatio
        ? (typeof aspectRatio === "number" && Number.isFinite(aspectRatio) && aspectRatio > 0
            ? aspectRatio
            : (initialSize.width > 0 && initialSize.height > 0 ? initialSize.width / initialSize.height : null))
        : null
    setIsFullscreen(false);
    setIsMinimized(false);
  }, [open, centerOnOpen, initialPosition, initialSize, computeCenteredPosition, getViewportConstrainedMaxSize, minSize.height, minSize.width, lockAspectRatio, aspectRatio]);

  // Handle mouse events for dragging
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!draggable || isFullscreen || isMinimized || isResizing) return;
    
    if (dragRef.current && dragRef.current.contains(e.target as Node)) {
      setIsDragging(true);
      setDragStart({
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      });
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging && !isFullscreen && !isMinimized) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragStart]);

  // Handle resize
  const resizeRafRef = useRef<number | null>(null);
  const pendingSizeRef = useRef<{ width: number; height: number } | null>(null);

  const handleResize = (
    _: React.SyntheticEvent,
    data: { size: { width: number; height: number }; handle?: string },
  ) => {
    if (isFullscreen || isMinimized) return;

    const maxV = viewportMaxSize
    const ratio = lockAspectRatio ? aspectRatioRef.current : null

    let nextW = data.size.width
    let nextH = data.size.height

    if (ratio && Number.isFinite(ratio) && ratio > 0) {
      const handle = String(data.handle || "")
      const clampW = (w: number) => Math.max(minSize.width, Math.min(maxV.width, w))
      const clampH = (h: number) => Math.max(minSize.height, Math.min(maxV.height, h))

      if (handle === "n" || handle === "s") {
        nextH = clampH(nextH)
        nextW = clampW(nextH * ratio)
        nextH = clampH(nextW / ratio)
      } else if (handle === "e" || handle === "w") {
        nextW = clampW(nextW)
        nextH = clampH(nextW / ratio)
        nextW = clampW(nextH * ratio)
      } else {
        // Corner/unknown: pick the closest valid ratio-fit within bounds.
        const wFromH = clampW(clampH(nextH) * ratio)
        const hFromW = clampH(clampW(nextW) / ratio)

        const cand1 = { width: wFromH, height: clampH(wFromH / ratio) }
        const cand2 = { width: clampW(hFromW * ratio), height: hFromW }

        const dw1 = Math.abs(cand1.width - nextW) + Math.abs(cand1.height - nextH)
        const dw2 = Math.abs(cand2.width - nextW) + Math.abs(cand2.height - nextH)
        nextW = (dw1 <= dw2 ? cand1.width : cand2.width)
        nextH = (dw1 <= dw2 ? cand1.height : cand2.height)
      }
    }

    const next = {
      width: Math.max(minSize.width, Math.min(maxV.width, nextW)),
      height: Math.max(minSize.height, Math.min(maxV.height, nextH)),
    }

    // With heavy content frozen during resize, we can update size immediately
    // so the box tracks the mouse 1:1.
    setSize(next)

    // Keep refs tidy in case a resize stop happens mid-frame.
    pendingSizeRef.current = null;
    if (resizeRafRef.current != null) {
      window.cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (resizeRafRef.current != null) {
        window.cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      pendingSizeRef.current = null;
    };
  }, []);

  const handleToggleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
    if (!isFullscreen) {
      setIsMinimized(false);
    }
  };

  const handleToggleMinimize = () => {
    setIsMinimized(!isMinimized);
    if (!isMinimized) {
      setIsFullscreen(false);
    }
  };

  const handleClose = () => {
    setIsFullscreen(false);
    setIsMinimized(false);
    onClose();
  };

  if (!open) return null;

  // Calculate dimensions based on state
  const getDimensions = () => {
    if (isFullscreen) {
      return {
        width: '100vw',
        height: '100vh',
        top: 0,
        left: 0,
        position: 'fixed' as const,
      };
    }
    
    if (isMinimized) {
      return {
        width: 300,
        height: 50,
        top: position.y,
        left: position.x,
        position: 'fixed' as const,
      };
    }
    
    return {
      width: size.width,
      height: size.height,
      top: position.y,
      left: position.x,
      position: 'fixed' as const,
    };
  };

  const dimensions = getDimensions();
  const headerMinHeight = denseHeader ? 30 : 48
  const headerPadding = denseHeader ? '2px 8px' : '8px 16px'
  const headerTitleVariant = denseHeader ? ('subtitle1' as const) : ('h6' as const)

  const modalContent = (
    <Box
      sx={{
        ...dimensions,
        zIndex: effectiveZIndex,
        pointerEvents: 'auto',
        ...(isMobile && !resizable && {
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
        }),
      }}
      className={className}
    >
      {resizable && !isFullscreen && !isMinimized ? (
        <ResizableBox
          width={size.width}
          height={size.height}
          minConstraints={[minSize.width, minSize.height]}
          maxConstraints={[viewportMaxSize.width, viewportMaxSize.height]}
          onResize={handleResize}
          onResizeStart={() => setIsResizing(true)}
          onResizeStop={() => setIsResizing(false)}
          lockAspectRatio={Boolean(lockAspectRatio)}
          resizeHandles={resizeHandles}
        >
          <Paper
            elevation={isFullscreen ? 0 : 8}
            sx={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: theme.palette.background.paper,
              borderRadius: isFullscreen ? 0 : 2,
              overflow: 'hidden',
              willChange: isResizing ? 'width,height' : 'auto',
            }}
          >
            {/* Header */}
            <Box
              ref={dragRef}
              onMouseDown={handleMouseDown}
              sx={{
                cursor: isDragging ? 'grabbing' : (draggable && !isFullscreen && !isMinimized ? 'grab' : 'default'),
                backgroundColor: theme.palette.primary.main,
                color: theme.palette.primary.contrastText,
                padding: headerPadding,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                userSelect: 'none',
                minHeight: headerMinHeight,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {draggable && !isFullscreen && !isMinimized && (
                  <DragIndicatorIcon sx={{ opacity: 0.7 }} />
                )}
                <Typography variant={headerTitleVariant} sx={{ fontWeight: 700, lineHeight: 1.1 }}>
                  {title}
                </Typography>
              </Box>
              
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                {showMinimizeButton && !isFullscreen && (
                  <IconButton
                    edge="end"
                    color="inherit"
                    onClick={handleToggleMinimize}
                    aria-label={isMinimized ? 'restore' : 'minimize'}
                    size="small"
                  >
                    <MinimizeIcon />
                  </IconButton>
                )}
                
                {showFullscreenButton && (
                  <IconButton
                    edge="end"
                    color="inherit"
                    onClick={handleToggleFullscreen}
                    aria-label={isFullscreen ? 'exit fullscreen' : 'fullscreen'}
                    size="small"
                  >
                    {isFullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
                  </IconButton>
                )}
                
                <IconButton
                  edge="end"
                  color="inherit"
                  onClick={handleClose}
                  aria-label="close"
                  size="small"
                >
                  <CloseIcon />
                </IconButton>
              </Box>
            </Box>

            {/* Content */}
            {!isMinimized && (
              <Box sx={{ flexGrow: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {children}
              </Box>
            )}
          </Paper>
        </ResizableBox>
      ) : (
        <Paper
          elevation={isFullscreen ? 0 : 8}
          sx={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: theme.palette.background.paper,
            borderRadius: isFullscreen ? 0 : 2,
            overflow: 'hidden',
            willChange: isResizing ? 'width,height' : 'auto',
          }}
        >
          {/* Header */}
          <Box
            ref={dragRef}
            onMouseDown={handleMouseDown}
            sx={{
              cursor: isDragging ? 'grabbing' : (draggable && !isFullscreen && !isMinimized ? 'grab' : 'default'),
              backgroundColor: theme.palette.primary.main,
              color: theme.palette.primary.contrastText,
              padding: headerPadding,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              userSelect: 'none',
              minHeight: headerMinHeight,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {draggable && !isFullscreen && !isMinimized && (
                <DragIndicatorIcon sx={{ opacity: 0.7 }} />
              )}
            <Typography variant={headerTitleVariant} sx={{ fontWeight: 700, lineHeight: 1.1 }}>
                {title}
              </Typography>
            </Box>
            
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              {showMinimizeButton && !isFullscreen && (
                <IconButton
                  edge="end"
                  color="inherit"
                  onClick={handleToggleMinimize}
                  aria-label={isMinimized ? 'restore' : 'minimize'}
                  size="small"
                >
                  <MinimizeIcon />
                </IconButton>
              )}
              
              {showFullscreenButton && (
                <IconButton
                  edge="end"
                  color="inherit"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? 'exit fullscreen' : 'fullscreen'}
                  size="small"
                >
                  {isFullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
                </IconButton>
              )}
              
              <IconButton
                edge="end"
                color="inherit"
                onClick={handleClose}
                aria-label="close"
                size="small"
              >
                <CloseIcon />
              </IconButton>
            </Box>
          </Box>

          {/* Content */}
          {!isMinimized && (
            <Box sx={{ flexGrow: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              {children}
            </Box>
          )}
        </Paper>
      )}
    </Box>
  );

  // Render in portal to ensure proper z-index layering
  return createPortal(modalContent, document.body);
};

export default ReusableModal;
