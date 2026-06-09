type FloorPlanTable = {
  id?: string;
  name?: string;
  number?: string | number;
  seats?: number;
  maxCovers?: number;
  minCovers?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  location?: { x?: number; y?: number };
  section?: string;
  assignedWaiter?: string;
  [key: string]: unknown;
};

type FloorPlanShape = {
  width?: number;
  height?: number;
  layout?: {
    width?: number;
    height?: number;
    tables?: FloorPlanTable[];
    obstacles?: Array<{ x?: number; y?: number; width?: number; height?: number }>;
  };
  tables?: FloorPlanTable[];
  [key: string]: unknown;
};

type BookingLike = {
  id?: string;
  guests?: number;
  covers?: number;
  partySize?: number;
  arrivalTime?: string;
  time?: string;
  date?: string;
  status?: string;
  revenue?: number;
  totalValue?: number;
  customerName?: string;
  durationMinutes?: number;
  tableNumber?: string | number;
  [key: string]: unknown;
};

export type FloorPlanOptimisationResult = {
  assignments: Array<{
    bookingId: string;
    tableId: string;
    tableName: string;
    score: number;
    rationale: string;
    covers: number;
    arrivalTime?: string;
    confidence: number;
  }>;
  waiterSections: Array<{
    section: string;
    tableIds: string[];
    covers: number;
  }>;
  suggestions: Array<{
    type: "assignment" | "section" | "layout" | "capacity" | "warning";
    priority: "high" | "medium" | "low";
    title: string;
    detail: string;
    action?: string;
  }>;
  warnings: string[];
  metrics: {
    assignedBookings: number;
    unassignedBookings: number;
    totalCovers: number;
    assignedCovers: number;
    totalCapacity: number;
    averageWalkingDistance: number;
    tableUtilisationPercent: number;
    coverFitPercent: number;
    sectionSpreadCovers: number;
    obstacleConflictCount: number;
    tightSpacingCount: number;
  };
};

const num = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const tableId = (table: FloorPlanTable, index: number) =>
  String(table.id || table.number || table.name || `table-${index}`);

const tableName = (table: FloorPlanTable, index: number) =>
  String(table.name || table.number || table.id || `Table ${index + 1}`);

const bookingCovers = (booking: BookingLike) =>
  Math.max(1, num(booking.guests ?? booking.covers ?? booking.partySize, 1));

const bookingTime = (booking: BookingLike) =>
  String(booking.arrivalTime || booking.time || "").slice(0, 5);

const bookingValue = (booking: BookingLike) =>
  num(booking.revenue ?? booking.totalValue, 0);

const tableCapacity = (table: FloorPlanTable) =>
  Math.max(1, num(table.maxCovers ?? table.seats, 2));

const tableMinCovers = (table: FloorPlanTable) =>
  Math.max(1, num(table.minCovers, 1));

const tableX = (table: FloorPlanTable) => num(table.x ?? table.location?.x, 0);
const tableY = (table: FloorPlanTable) => num(table.y ?? table.location?.y, 0);

function distanceFromServicePoint(table: FloorPlanTable, width: number, height: number) {
  const serviceX = width * 0.08;
  const serviceY = height * 0.5;
  const dx = tableX(table) - serviceX;
  const dy = tableY(table) - serviceY;
  return Math.sqrt(dx * dx + dy * dy);
}

function tableDistance(a: FloorPlanTable, b: FloorPlanTable) {
  const ax = tableX(a) + num(a.width, 80) / 2;
  const ay = tableY(a) + num(a.height, 80) / 2;
  const bx = tableX(b) + num(b.width, 80) / 2;
  const by = tableY(b) + num(b.height, 80) / 2;
  return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
}

function overlapsObstacle(
  table: FloorPlanTable,
  obstacles: NonNullable<FloorPlanShape["layout"]>["obstacles"],
) {
  const x = tableX(table);
  const y = tableY(table);
  const width = num(table.width, 80);
  const height = num(table.height, 80);
  return (obstacles || []).some((obstacle) => {
    const ox = num(obstacle.x, 0);
    const oy = num(obstacle.y, 0);
    const ow = num(obstacle.width, 0);
    const oh = num(obstacle.height, 0);
    return x < ox + ow && x + width > ox && y < oy + oh && y + height > oy;
  });
}

export function optimiseFloorPlanAssignments(input: {
  floorPlan: FloorPlanShape;
  bookings: BookingLike[];
  waiterSectionCount?: number;
}): FloorPlanOptimisationResult {
  const layout = input.floorPlan.layout || {};
  const width = num(input.floorPlan.width ?? layout.width, 1000);
  const height = num(input.floorPlan.height ?? layout.height, 800);
  const tables = [...((layout.tables || input.floorPlan.tables || []) as FloorPlanTable[])];
  const bookings = [...(input.bookings || [])]
    .filter((booking) => !booking.tableNumber)
    .filter((booking) => !["cancelled", "canceled", "no show", "noshow"].includes(String(booking.status || "").toLowerCase()))
    .sort((a, b) => {
      const coverDiff = bookingCovers(b) - bookingCovers(a);
      if (coverDiff) return coverDiff;
      return bookingValue(b) - bookingValue(a) || bookingTime(a).localeCompare(bookingTime(b));
    });

  const warnings: string[] = [];
  const suggestions: FloorPlanOptimisationResult["suggestions"] = [];
  const usedTables = new Set<string>();
  const assignments: FloorPlanOptimisationResult["assignments"] = [];
  const obstacles = layout.obstacles || [];

  for (const booking of bookings) {
    const covers = bookingCovers(booking);
    const candidates = tables
      .map((table, index) => {
        const id = tableId(table, index);
        const capacity = tableCapacity(table);
        const minCovers = tableMinCovers(table);
        const spareSeats = capacity - covers;
        const walkingDistance = distanceFromServicePoint(table, width, height);
        const obstaclePenalty = overlapsObstacle(table, obstacles) ? 10000 : 0;
        const fitPenalty = covers > capacity ? 100000 : covers < minCovers ? 500 : 0;
        const fitRatio = covers / capacity;
        const valuePriority = Math.min(20, bookingValue(booking) / 10);
        const timePenalty = bookingTime(booking) ? 0 : 12;
        const fitReward = fitRatio >= 0.65 && fitRatio <= 1 ? -35 : fitRatio < 0.5 ? 35 : 0;
        const score = spareSeats * 20 + walkingDistance * 0.05 + obstaclePenalty + fitPenalty + timePenalty + fitReward - valuePriority;
        return { table, index, id, capacity, spareSeats, score, walkingDistance, fitRatio };
      })
      .filter((candidate) => !usedTables.has(candidate.id))
      .filter((candidate) => covers <= candidate.capacity)
      .sort((a, b) => a.score - b.score);

    const chosen = candidates[0];
    if (!chosen) {
      const message = `No suitable table found for booking ${String(booking.id || "unknown")} (${covers} covers).`;
      warnings.push(message);
      suggestions.push({
        type: "capacity",
        priority: "high",
        title: "Add or join tables for larger parties",
        detail: message,
        action: "Review table joining rules or add a larger-capacity table for this service.",
      });
      continue;
    }

    usedTables.add(chosen.id);
    assignments.push({
      bookingId: String(booking.id || `booking-${assignments.length + 1}`),
      tableId: chosen.id,
      tableName: tableName(chosen.table, chosen.index),
      score: Math.round(chosen.score * 100) / 100,
      covers,
      arrivalTime: bookingTime(booking) || undefined,
      confidence: Math.max(50, Math.min(99, Math.round(100 - chosen.score / 20))),
      rationale: `${covers} covers${bookingTime(booking) ? ` at ${bookingTime(booking)}` : ""} matched to ${tableName(chosen.table, chosen.index)} with ${chosen.spareSeats} spare seat${chosen.spareSeats === 1 ? "" : "s"}.`,
    });
  }

  const sectionCount = Math.max(1, Math.min(8, Math.floor(num(input.waiterSectionCount, 3))));
  const sectionBuckets = Array.from({ length: sectionCount }, (_, index) => ({
    section: `Section ${index + 1}`,
    tableIds: [] as string[],
    covers: 0,
  }));

  tables
    .map((table, index) => ({ table, index, id: tableId(table, index), covers: tableCapacity(table) }))
    .sort((a, b) => tableX(a.table) - tableX(b.table) || tableY(a.table) - tableY(b.table))
    .forEach((row) => {
      const target = sectionBuckets.sort((a, b) => a.covers - b.covers)[0];
      target.tableIds.push(row.id);
      target.covers += row.covers;
    });

  const sectionSpread = sectionBuckets.length
    ? Math.max(...sectionBuckets.map((section) => section.covers)) - Math.min(...sectionBuckets.map((section) => section.covers))
    : 0;
  if (sectionSpread > 8) {
    suggestions.push({
      type: "section",
      priority: "medium",
      title: "Rebalance waiter sections",
      detail: `Waiter section capacity spread is ${sectionSpread} covers between busiest and lightest sections.`,
      action: "Move one or two high-capacity tables from the busiest section into the lightest section.",
    });
  } else if (sectionBuckets.length > 0) {
    suggestions.push({
      type: "section",
      priority: "low",
      title: "Waiter sections are balanced",
      detail: `Sections are balanced across ${sectionBuckets.length} waiter areas with a ${sectionSpread}-cover spread.`,
      action: "Keep this section split unless staff count changes.",
    });
  }

  const obstacleTables = tables.filter((table) => overlapsObstacle(table, obstacles));
  if (obstacleTables.length > 0) {
    suggestions.push({
      type: "layout",
      priority: "high",
      title: "Move tables away from obstacles",
      detail: `${obstacleTables.length} table${obstacleTables.length === 1 ? "" : "s"} overlap an obstacle or restricted area.`,
      action: "Move overlapping tables before applying booking assignments.",
    });
  }

  const tightPairs: string[] = [];
  for (let i = 0; i < tables.length; i += 1) {
    for (let j = i + 1; j < tables.length; j += 1) {
      if (tableDistance(tables[i], tables[j]) < 90) {
        tightPairs.push(`${tableName(tables[i], i)} / ${tableName(tables[j], j)}`);
      }
    }
  }
  if (tightPairs.length > 0) {
    suggestions.push({
      type: "layout",
      priority: tightPairs.length > 3 ? "high" : "medium",
      title: "Improve table spacing",
      detail: `${tightPairs.length} close table pair${tightPairs.length === 1 ? "" : "s"} may slow service or affect guest comfort.`,
      action: `Check spacing around ${tightPairs.slice(0, 3).join(", ")}.`,
    });
  }

  const totalCovers = bookings.reduce((sum, booking) => sum + bookingCovers(booking), 0);
  const assignedCovers = assignments.reduce((sum, assignment) => {
    const booking = bookings.find((item) => String(item.id || "") === assignment.bookingId);
    return sum + (booking ? bookingCovers(booking) : 0);
  }, 0);
  const averageWalkingDistance = assignments.length
    ? assignments.reduce((sum, assignment) => {
        const table = tables.find((item, index) => tableId(item, index) === assignment.tableId);
        return sum + (table ? distanceFromServicePoint(table, width, height) : 0);
      }, 0) / assignments.length
    : 0;
  const totalCapacity = tables.reduce((sum, table) => sum + tableCapacity(table), 0);
  const coverFitPercent = totalCovers ? Math.round((assignedCovers / totalCovers) * 100) : 100;

  if (tables.length > 0 && totalCovers > totalCapacity * 0.9) {
    suggestions.push({
      type: "capacity",
      priority: "high",
      title: "Demand is close to floor capacity",
      detail: `${totalCovers} requested covers against ${totalCapacity} configured seats leaves very little recovery space.`,
      action: "Hold one flexible table or define joinable tables before the service starts.",
    });
  }

  return {
    assignments,
    waiterSections: sectionBuckets,
    suggestions: [
      ...suggestions,
      ...assignments.slice(0, 5).map((assignment) => ({
        type: "assignment" as const,
        priority: "low" as const,
        title: `Assign booking to ${assignment.tableName}`,
        detail: assignment.rationale,
        action: `Set booking ${assignment.bookingId} to table ${assignment.tableName}.`,
      })),
    ],
    warnings,
    metrics: {
      assignedBookings: assignments.length,
      unassignedBookings: bookings.length - assignments.length,
      totalCovers,
      assignedCovers,
      totalCapacity,
      averageWalkingDistance: Math.round(averageWalkingDistance),
      tableUtilisationPercent: totalCapacity ? Math.round((assignedCovers / totalCapacity) * 100) : 0,
      coverFitPercent,
      sectionSpreadCovers: sectionSpread,
      obstacleConflictCount: obstacleTables.length,
      tightSpacingCount: tightPairs.length,
    },
  };
}
