"use client"

import React, { useMemo, useState } from "react"
import { subDays } from "date-fns"
import DataHeader, { type DataHeaderProps } from "../../reusable/DataHeader"
import { calculateDateRange } from "../../../utils/reportHelpers"
import type { HRReportProps } from "./reportTypes"

export type HRReportDateType = "day" | "week" | "month" | "custom"

const HR_REPORT_DATE_TYPES: HRReportDateType[] = ["day", "week", "month", "custom"]

export function useHRReportDateState(defaultDateType: HRReportDateType = "week") {
  const [dateType, setDateType] = useState<HRReportDateType>(defaultDateType)
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date())
  const [customStartDate, setCustomStartDate] = useState<Date>(() => subDays(new Date(), 7))
  const [customEndDate, setCustomEndDate] = useState<Date>(() => new Date())

  const { startDate, endDate } = useMemo(
    () => calculateDateRange(dateType, currentDate, customStartDate, customEndDate),
    [dateType, currentDate, customStartDate, customEndDate]
  )

  return {
    dateType,
    setDateType,
    currentDate,
    setCurrentDate,
    customStartDate,
    customEndDate,
    setCustomDateRange: (start: Date, end: Date) => {
      setCustomStartDate(start)
      setCustomEndDate(end)
    },
    startDate,
    endDate,
  }
}

export type HRReportDataHeaderProps = HRReportProps &
  Pick<
    DataHeaderProps,
    | "searchTerm"
    | "onSearchChange"
    | "searchPlaceholder"
    | "filters"
    | "filtersExpanded"
    | "onFiltersToggle"
    | "columns"
    | "columnVisibility"
    | "onColumnVisibilityChange"
    | "groupByOptions"
    | "groupByValue"
    | "onGroupByChange"
    | "sortOptions"
    | "sortValue"
    | "sortDirection"
    | "onSortChange"
    | "onCreateNew"
    | "createButtonLabel"
    | "additionalButtons"
    | "singleRow"
  > & {
    currentDate: Date
    onDateChange: (date: Date) => void
    dateType: HRReportDateType
    onDateTypeChange: (type: HRReportDateType) => void
    customStartDate: Date
    customEndDate: Date
    onCustomDateRangeChange: (start: Date, end: Date) => void
    onExportCSV?: () => void
    onExportPDF?: () => void
  }

/**
 * Standard HR report toolbar: date range controls, report selector (via headerControls),
 * and export actions aligned to the right.
 */
const HRReportDataHeader: React.FC<HRReportDataHeaderProps> = ({
  headerControls,
  currentDate,
  onDateChange,
  dateType,
  onDateTypeChange,
  customStartDate,
  customEndDate,
  onCustomDateRangeChange,
  onExportCSV,
  onExportPDF,
  singleRow = true,
  ...rest
}) => {
  return (
    <DataHeader
      showDateControls
      availableDateTypes={HR_REPORT_DATE_TYPES}
      currentDate={currentDate}
      onDateChange={onDateChange}
      dateType={dateType}
      onDateTypeChange={(value) => onDateTypeChange(value as HRReportDateType)}
      customStartDate={customStartDate}
      customEndDate={customEndDate}
      onCustomDateRangeChange={onCustomDateRangeChange}
      additionalControls={headerControls}
      onExportCSV={onExportCSV}
      onExportPDF={onExportPDF}
      singleRow={singleRow}
      {...rest}
    />
  )
}

export default HRReportDataHeader
