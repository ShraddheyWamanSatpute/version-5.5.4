"use client"
import { useLocation } from "react-router-dom"

import React, { useState, useEffect, useMemo, useCallback, useRef, forwardRef, useImperativeHandle } from 'react'
import {
  Box,
  Typography,
  TextField,
  Button,
  Grid,
  InputAdornment,
  FormControl,
  FormLabel,
  InputLabel,
  Select,
  MenuItem,
  RadioGroup,
  FormControlLabel,
  Radio,
  Alert,
  IconButton,
  Paper,
  Tabs,
  Tab,
  Chip,
  Switch,
  Divider,
} from "@mui/material"
import Autocomplete from "@mui/material/Autocomplete"
import {
  CloudUpload as CloudUploadIcon,
  Add as AddIcon,
  Delete as DeleteIcon,
} from "@mui/icons-material"
import { useStock } from "../../../../backend/context/StockContext"
import type { Product, TabPanelProps } from "../../../../backend/interfaces/Stock"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../../reusable/CRUDModal"
import CategoryForm from "./CategoryForm"
import CourseForm from "./CourseForm"
import MeasureForm from "./MeasureForm"
import SupplierForm from "./SupplierForm"
// Reuse the local `TabbedProductFormRef` type for modal-submit wiring.
import { isPurchaseUnitDefault, normalizePurchaseDefaults } from "../../../utils/stockPurchaseDefaults"
import {
  applyGenerateBarcodeFromSku,
  mergeBarcodeAlias,
  removeBarcodeAlias as removeBarcodeAliasValue,
  safeTrim,
} from "../utils/productBarcoding"

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`product-tabpanel-${index}`}
      aria-labelledby={`product-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  )
}

interface TabbedProductFormProps {
  product?: Product | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface TabbedProductFormRef {
  submit: () => void
}

const TabbedProductForm = forwardRef<TabbedProductFormRef, TabbedProductFormProps>(({
  product,
  mode,
  onSave,
}, ref) => {
  const { 
    state: stockState, 
    fetchCourses,
    saveCourse,
    saveMeasure,
    createCategory,
    createSupplier,
    createProduct,
  } = useStock()
  const { 
    suppliers = [], 
    measures = [], 
    salesDivisions = [], 
    categories = [], 
    subcategories = [] 
  } = stockState

  const [tabValue, setTabValue] = useState(0)
  const [recipeMeasureTab, setRecipeMeasureTab] = useState(0)
  const [, setImageFile] = useState<File | null>(null)
  const [courseOptions, setCourseOptions] = useState<any[]>([])
  const [taxPercent, setTaxPercent] = useState<number>(0)
  const [validationErrors, setValidationErrors] = useState<{
    name?: string
    purchasePrice?: string
    salesPrice?: string
    duplicatePurchaseUnits?: string
    duplicateSalesUnits?: string
  }>({})
  const [salesTaxPercent, setSalesTaxPercent] = useState<number>(0)
  const [, setHasDuplicatePurchaseUnits] = useState<boolean>(false)
  const [, setHasDuplicateSalesUnits] = useState<boolean>(false)
  const [calculatedCostPerBaseUnit, ] = useState<number>(0)
  const [calculatedGrossProfit, ] = useState<number>(0)
  const [calculatedProfitMargin, ] = useState<number>(0)

  const [barcodeAliasDraft, setBarcodeAliasDraft] = useState("")
  const [barcodeScanDraft, setBarcodeScanDraft] = useState("")
  // Avoid temporal-dead-zone issues by reading current product data through a ref in callbacks
  // that are declared before `productData` is initialized.
  const productDataRef = useRef<any>(null)

  const makeLocalId = useCallback(() => {
    // Prefer crypto.randomUUID when available (browser), fall back for older environments.
    try {
      const w = window as any
      if (w?.crypto?.randomUUID) return w.crypto.randomUUID()
    } catch {
      // ignore
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
  }, [])

  const withLocalIds = useCallback((p: Product): Product => {
    const next: any = { ...(p as any) }
    if (next.purchase?.units && Array.isArray(next.purchase.units)) {
      next.purchase = normalizePurchaseDefaults({
        ...next.purchase,
        units: next.purchase.units.map((u: any) => ({ ...u, __localId: u?.__localId || makeLocalId() })),
      }) as any
    }
    if (next.sale?.units && Array.isArray(next.sale.units)) {
      next.sale = { ...next.sale }
      next.sale.units = next.sale.units.map((u: any) => {
        const unit = { ...u, __localId: u?.__localId || makeLocalId() }
        if (unit.recipe?.ingredients && Array.isArray(unit.recipe.ingredients)) {
          unit.recipe = { ...unit.recipe }
          unit.recipe.ingredients = unit.recipe.ingredients.map((i: any) => ({ ...i, __localId: i?.__localId || makeLocalId() }))
        }
        return unit
      })
    }
    return next as Product
  }, [makeLocalId])

  const filterByName = useCallback((options: any[], inputValue: string) => {
    const q = String(inputValue || "").trim().toLowerCase()
    if (!q) return options || []
    return (options || []).filter((o: any) => String(o?.name || "").toLowerCase().includes(q))
  }, [])

  const renderAutocompleteOption = useCallback((props: any, option: any, state?: any) => {
    // Ensure stable unique keys even when names repeat (e.g. "Wet").
    const idx = state?.index ?? (props as any)?.["data-option-index"]
    const keyBase = option?.__create
      ? `__create__${String(option?.inputValue || option?.name || "")}`
      : String(option?.id || option?.code || option?.key || option?.name || "")
    const key = `${keyBase}__${idx ?? ""}`
    return (
      <li {...props} key={key}>
        {option?.__create ? String(option?.name || "") : String(option?.name || "")}
      </li>
    )
  }, [])

  const ingredientProductOptions = useMemo(() => {
    const all = (stockState.products || []) as any[]
    // Avoid TDZ: `productData` is initialized later in this file.
    // The incoming `product` prop contains the id when editing; that's enough to exclude self.
    const selfId = String(product?.id || "")
    // Keep full objects (Autocomplete expects full option objects), but filter once.
    return all.filter((p) => String(p?.id || "") && String(p?.id || "") !== selfId)
  }, [stockState.products, product?.id])

  const limitOptions = useCallback((list: any[], max = 75) => (list.length > max ? list.slice(0, max) : list), [])

  type QuickCreateKind = "SaleDivision" | "Category" | "Subcategory" | "Course" | "Measure" | "Supplier" | "Product"
  const [quickCreateOpen, setQuickCreateOpen] = useState(false)
  const [quickCreateKind, setQuickCreateKind] = useState<QuickCreateKind>("Category")
  const [quickCreateSeed, setQuickCreateSeed] = useState<any>(null)
  const [quickCreateFormData, setQuickCreateFormData] = useState<any>(null)
  const quickCreateProductFormRef = useRef<TabbedProductFormRef>(null)

  const openQuickCreate = (kind: QuickCreateKind, initialName?: string) => {
    setQuickCreateKind(kind)
    const name = initialName || ""
    if (kind === "SaleDivision" || kind === "Category" || kind === "Subcategory") {
      const current = productDataRef.current || {}
      setQuickCreateSeed({
        name,
        description: "",
        kind,
        salesDivision: kind === "Category" ? String(current.salesDivisionId || "") : "",
        parentCategory: kind === "Subcategory" ? String(current.categoryId || "") : "",
      })
    } else if (kind === "Course") {
      setQuickCreateSeed({ name, description: "", active: true })
    } else if (kind === "Measure") {
      setQuickCreateSeed({ name, abbreviation: "", description: "", active: true })
    } else if (kind === "Supplier") {
      setQuickCreateSeed({ name, address: "", ref: "", orderUrl: "", description: "", active: true, contacts: [] })
    } else if (kind === "Product") {
      setQuickCreateSeed({ name })
    } else {
      setQuickCreateSeed({ name })
    }
    setQuickCreateFormData(null)
    setQuickCreateOpen(true)
  }

  const closeQuickCreate = () => {
    setQuickCreateOpen(false)
  }

  const [pendingMeasureApply, setPendingMeasureApply] = useState<null | {
    target: "purchaseUnit" | "salesUnit" | "recipeIngredient"
    unitIndex?: number
    ingredientUnitIndex?: number
    ingredientIndex?: number
  }>(null)

  const [pendingSupplierApply, setPendingSupplierApply] = useState<null | {
    target: "purchaseUnit"
    unitIndex: number
  }>(null)

  const [pendingProductApply, setPendingProductApply] = useState<null | {
    target: "recipeIngredient"
    ingredientUnitIndex: number
    ingredientIndex: number
  }>(null)

  const openMeasureCreate = useCallback(
    (initialName: string, applyTo: NonNullable<typeof pendingMeasureApply>) => {
      setPendingMeasureApply(applyTo)
      openQuickCreate("Measure", initialName)
    },
    [openQuickCreate],
  )

  const openSupplierCreate = useCallback(
    (initialName: string, applyTo: NonNullable<typeof pendingSupplierApply>) => {
      setPendingSupplierApply(applyTo)
      openQuickCreate("Supplier", initialName)
    },
    [openQuickCreate],
  )

  const openProductCreate = useCallback(
    (initialName: string, applyTo: NonNullable<typeof pendingProductApply>) => {
      setPendingProductApply(applyTo)
      openQuickCreate("Product", initialName)
    },
    [openQuickCreate],
  )

  const handleQuickCreateCategorySave = useCallback(
    async (data: any) => {
      try {
        if (!createCategory) throw new Error("createCategory is not available")
        const kind = String(data?.kind || quickCreateKind)
        const payload = {
          ...data,
          kind,
          // keep both legacy + new key names to match different providers
          salesDivisionId: data?.salesDivision || data?.salesDivisionId || "",
          salesDivision: data?.salesDivision || data?.salesDivisionId || "",
          parentCategoryId: data?.parentCategory || data?.parentCategoryId || "",
          parentCategory: data?.parentCategory || data?.parentCategoryId || "",
          active: data?.active !== false,
        }
        const createdId = await createCategory(payload)
        const id = String(createdId || "")
        setQuickCreateOpen(false)
        if (!id) return
        if (kind === "SaleDivision") {
          setProductData((prev) => ({ ...prev, salesDivisionId: id, categoryId: "", subcategoryId: "" }))
        } else if (kind === "Category") {
          setProductData((prev) => ({
            ...prev,
            salesDivisionId: payload.salesDivisionId || prev.salesDivisionId,
            categoryId: id,
            subcategoryId: "",
          }))
        } else if (kind === "Subcategory") {
          setProductData((prev) => {
            const categoryId = payload.parentCategoryId || prev.categoryId
            const category = (categories || []).find((c: any) => c.id === categoryId)
            const getCategorySalesDivisionId = (c: any): string =>
              c?.salesDivisionId || c?.salesDivision || c?.parentDivisionId || c?.parentSalesDivisionId || ""
            return {
              ...prev,
              categoryId,
              subcategoryId: id,
              salesDivisionId: getCategorySalesDivisionId(category) || prev.salesDivisionId,
            }
          })
        }
      } catch (e) {
        console.error("Quick create category failed:", e)
      }
    },
    [createCategory, quickCreateKind, categories],
  )

  const handleQuickCreateCourseSave = useCallback(
    async (data: any) => {
      try {
        if (!saveCourse) throw new Error("saveCourse is not available")
        const createdId = await saveCourse(data)
        const id = String(createdId || "")
        setQuickCreateOpen(false)
        if (id) setProductData((prev) => ({ ...prev, course: id }))
      } catch (e) {
        console.error("Quick create course failed:", e)
      }
    },
    [saveCourse],
  )

  const handleQuickCreateMeasureSave = useCallback(
    async (data: any) => {
      try {
        if (!saveMeasure) throw new Error("saveMeasure is not available")
        const createdId = await saveMeasure(data)
        const id = String(createdId || "")
        setQuickCreateOpen(false)
        if (!id) return
        const apply = pendingMeasureApply
        setPendingMeasureApply(null)
        if (!apply) return

        // Apply the created measure to the target field without calling other closures (avoid TDZ issues).
        setProductData((prev) => {
          if (apply.target === "purchaseUnit" && typeof apply.unitIndex === "number") {
            const units = [...(prev.purchase?.units || [])]
            const u = units[apply.unitIndex] || {}
            units[apply.unitIndex] = { ...u, measure: id }
            return { ...prev, purchase: { ...(prev.purchase || {}), units } } as any
          }
          if (apply.target === "salesUnit" && typeof apply.unitIndex === "number") {
            const units = [...(prev.sale?.units || [])]
            const u = units[apply.unitIndex] || {}
            units[apply.unitIndex] = { ...u, measure: id }
            return { ...prev, sale: { ...(prev.sale || {}), units } } as any
          }
          if (
            apply.target === "recipeIngredient" &&
            typeof apply.ingredientUnitIndex === "number" &&
            typeof apply.ingredientIndex === "number"
          ) {
            const saleUnits = [...(prev.sale?.units || [])]
            const saleUnit = saleUnits[apply.ingredientUnitIndex] || {}
            const recipe = { ...(saleUnit.recipe || {}) }
            const ingredients = [...(recipe.ingredients || [])]
            const ing = ingredients[apply.ingredientIndex] || {}
            ingredients[apply.ingredientIndex] = { ...ing, measure: id }
            recipe.ingredients = ingredients
            saleUnits[apply.ingredientUnitIndex] = { ...saleUnit, recipe }
            return { ...prev, sale: { ...(prev.sale || {}), units: saleUnits } } as any
          }
          return prev
        })
      } catch (e) {
        console.error("Quick create measure failed:", e)
      }
    },
    [saveMeasure, pendingMeasureApply],
  )

  const handleQuickCreateSupplierSave = useCallback(
    async (data: any) => {
      try {
        if (!createSupplier) throw new Error("createSupplier is not available")
        const createdId = await createSupplier(data)
        const id = String(createdId || "")
        setQuickCreateOpen(false)
        if (!id) return
        const apply = pendingSupplierApply
        setPendingSupplierApply(null)
        if (!apply) return

        setProductData((prev: any) => {
          if (apply.target === "purchaseUnit" && typeof apply.unitIndex === "number") {
            const units = [...(prev.purchase?.units || [])]
            const u = units[apply.unitIndex] || {}
            units[apply.unitIndex] = { ...u, supplierId: id }
            const updatedUnit = units[apply.unitIndex]
            const isDefault = isPurchaseUnitDefault(prev.purchase, u)
            return {
              ...prev,
              purchase: normalizePurchaseDefaults({
                ...(prev.purchase || {}),
                units,
                ...(isDefault && updatedUnit
                  ? { defaultMeasure: updatedUnit.measure, defaultSupplier: id }
                  : {}),
              }),
            }
          }
          return prev
        })
      } catch (e) {
        console.error("Quick create supplier failed:", e)
      }
    },
    [createSupplier, pendingSupplierApply],
  )

  const handleQuickCreateProductSave = useCallback(
    async (data: any) => {
      try {
        if (!createProduct) throw new Error("createProduct is not available")
        const created = await createProduct(data)
        const id = String((created as any)?.id || created || "")
        setQuickCreateOpen(false)
        if (!id) return
        const apply = pendingProductApply
        setPendingProductApply(null)
        if (!apply) return

        setProductData((prev: any) => {
          const saleUnits = [...(prev.sale?.units || [])]
          const saleUnit = saleUnits[apply.ingredientUnitIndex] || {}
          const recipe = { ...(saleUnit.recipe || {}) }
          const ingredients = [...(recipe.ingredients || [])]
          const ing = ingredients[apply.ingredientIndex] || {}
          ingredients[apply.ingredientIndex] = { ...ing, itemId: id }
          recipe.ingredients = ingredients
          saleUnits[apply.ingredientUnitIndex] = { ...saleUnit, recipe }
          return { ...prev, sale: { ...(prev.sale || {}), units: saleUnits } } as any
        })
      } catch (e) {
        console.error("Quick create product failed:", e)
      }
    },
    [createProduct, pendingProductApply],
  )

  const handleQuickCreateProductSaveProxy = useCallback(
    async (payloadOrEvent: any) => {
      // CRUDModal save passes a click event; in that case, submit the inner form via ref.
      const isEvent =
        payloadOrEvent && typeof payloadOrEvent === "object" && "nativeEvent" in payloadOrEvent && "target" in payloadOrEvent
      if (isEvent) {
        quickCreateProductFormRef.current?.submit?.()
        return
      }
      await handleQuickCreateProductSave(payloadOrEvent)
    },
    [handleQuickCreateProductSave],
  )

  // Helper functions for duplicate checking
  const checkDuplicatePurchaseUnits = () => {
    const measures = new Set()
    let hasDuplicates = false
    
    productData.purchase?.units?.forEach((unit) => {
      const key = `${unit.supplierId}-${unit.measure}`
      if (measures.has(key)) {
        hasDuplicates = true
      } else {
        measures.add(key)
      }
    })
    
    return hasDuplicates
  }

  const checkDuplicateSalesUnits = () => {
    const measures = new Set()
    let hasDuplicates = false
    
    productData.sale?.units?.forEach((unit) => {
      if (measures.has(unit.measure)) {
        hasDuplicates = true
      } else {
        measures.add(unit.measure)
      }
    })
    
    return hasDuplicates
  }

  // Add a new purchase unit
  const addPurchaseUnit = () => {
    setProductData((prev) => ({
      ...prev,
      purchase: {
        ...prev.purchase!,
        units: [
          ...(prev.purchase?.units || []),
          {
            __localId: makeLocalId(),
            price: 0,
            measure: measures[0]?.id || "",
            supplierId: suppliers[0]?.id || "",
            quantity: 1,
          },
        ],
      },
    }))
  }

  // Remove a purchase unit
  const removePurchaseUnit = (index: number) => {
    setProductData((prev) => {
      const units = (prev.purchase?.units || []).filter((_, i) => i !== index)
      const purchase = normalizePurchaseDefaults({
        ...prev.purchase!,
        units,
        ...(units.length === 0 ? { defaultMeasure: "", defaultSupplier: "" } : {}),
      })
      return { ...prev, purchase: purchase! }
    })
  }

  // Update a purchase unit
  const updatePurchaseUnit = (index: number, field: string, value: any) => {
    setProductData((prev) => {
      const updatedUnits = [...(prev.purchase?.units || [])]
      const current = updatedUnits[index]
      updatedUnits[index] = { ...current, [field]: value }

      let purchase: any = { ...prev.purchase!, units: updatedUnits }
      if (isPurchaseUnitDefault(prev.purchase, current) && (field === "measure" || field === "supplierId")) {
        purchase = {
          ...purchase,
          defaultMeasure: field === "measure" ? value : purchase.defaultMeasure,
          defaultSupplier: field === "supplierId" ? value : purchase.defaultSupplier,
        }
      }
      return { ...prev, purchase: normalizePurchaseDefaults(purchase)! }
    })
  }

  // Add a new sales unit
  const addSalesUnit = () => {
    setProductData((prev) => ({
      ...prev,
      sale: {
        ...prev.sale!,
        units: [
          ...(prev.sale?.units || []),
          {
            __localId: makeLocalId(),
            price: 0,
            measure: measures[0]?.id || "",
            quantity: 1,
          },
        ],
      },
    }))
  }

  // Remove a sales unit
  const removeSalesUnit = (index: number) => {
    setProductData((prev) => ({
      ...prev,
      sale: {
        ...prev.sale!,
        units: (prev.sale?.units || []).filter((_, i) => i !== index),
      },
    }))
  }

  // Update a sales unit
  const updateSalesUnit = (index: number, field: string, value: any) => {
    setProductData((prev) => {
      const updatedUnits = [...(prev.sale?.units || [])]
      updatedUnits[index] = {
        ...updatedUnits[index],
        [field]: value,
      }
      return {
        ...prev,
        sale: {
          ...prev.sale!,
          units: updatedUnits,
        },
      }
    })
  }

  // Add a new ingredient to a specific sale unit's recipe
  const addIngredient = (unitIndex: number) => {
    setProductData((prev) => {
      const updatedUnits = [...(prev.sale?.units || [])]
      const unit = updatedUnits[unitIndex]
      
      updatedUnits[unitIndex] = {
        ...unit,
        recipe: {
          ...(unit.recipe || {}),
          ingredients: [
            ...(unit.recipe?.ingredients || []),
            { __localId: makeLocalId(), type: "", itemId: "", measure: "", quantity: 0 }
          ]
        }
      }
      
      return {
        ...prev,
        sale: {
          ...prev.sale!,
          units: updatedUnits
        }
      }
    })
  }

  // Update an ingredient in a specific sale unit's recipe
  const updateIngredient = (unitIndex: number, ingredientIndex: number, field: string, value: any) => {
    setProductData((prev) => {
      const updatedUnits = [...(prev.sale?.units || [])]
      const unit = updatedUnits[unitIndex]
      const updatedIngredients = [...(unit.recipe?.ingredients || [])]
      
      updatedIngredients[ingredientIndex] = {
        ...updatedIngredients[ingredientIndex],
        [field]: value,
      }

      // Auto-fill measure if product is selected
      if (field === "itemId" && typeof value === "string") {
        const selectedProduct = stockState.products.find((p: any) => p.id === value)
        if (selectedProduct?.purchase?.defaultMeasure) {
          updatedIngredients[ingredientIndex].measure = selectedProduct.purchase.defaultMeasure
        }
      }

      updatedUnits[unitIndex] = {
        ...unit,
        recipe: {
          ...(unit.recipe || {}),
          ingredients: updatedIngredients
        }
      }

      return {
        ...prev,
        sale: {
          ...prev.sale!,
          units: updatedUnits
        }
      }
    })
  }

  // Remove an ingredient from a specific sale unit's recipe
  const removeIngredient = (unitIndex: number, ingredientIndex: number) => {
    setProductData((prev) => {
      const updatedUnits = [...(prev.sale?.units || [])]
      const unit = updatedUnits[unitIndex]
      const updatedIngredients = [...(unit.recipe?.ingredients || [])]
      updatedIngredients.splice(ingredientIndex, 1)
      
      updatedUnits[unitIndex] = {
        ...unit,
        recipe: {
          ...(unit.recipe || {}),
          ingredients: updatedIngredients
        }
      }
      
      return {
        ...prev,
        sale: {
          ...prev.sale!,
          units: updatedUnits
        }
      }
    })
  }

  // Initialize product state
  const [productData, setProductData] = useState<Product>({
    id: "",
    name: "",
    description: "",
    sku: "",
    barcode: "",
    barcodeFormat: "auto",
    barcodeAliases: [],
    image: "",
    type: "purchase-only",
    categoryId: "",
    subcategoryId: "",
    salesDivisionId: "",
    course: "",
    active: true,
    purchase: {
      supplierId: suppliers[0]?.id || "",
      price: 0,
      measure: measures[0]?.id || "",
      quantity: 1,
      defaultMeasure: measures[0]?.id || "",
      units: [{
        __localId: makeLocalId(),
        price: 0,
        measure: measures[0]?.id || "",
        supplierId: suppliers[0]?.id || "",
        quantity: 1,
      }],
      taxPercent: 0,
    },
    sale: {
      price: 0,
      measure: measures[0]?.id || "",
      quantity: 1,
      supplierId: "",
      defaultMeasure: measures[0]?.id || "",
      units: [{
        __localId: makeLocalId(),
        price: 0,
        measure: measures[0]?.id || "",
        quantity: 1,
      }],
      taxPercent: 0,
    },
    recipe: {
      items: [],
      instructions: "",
      prepTime: 0,
      cookTime: 0,
      servings: 1,
    },
    stockTracking: {
      enabled: true,
      currentStock: 0,
      minStock: 0,
      maxStock: 0,
      reorderPoint: 0,
      reorderQuantity: 0,
    },
    ingredients: [],
    salesPrice: 0,
    purchasePrice: 0,
    predictedStock: 0,
    expiration: {
      enabled: false,
      expiryDate: "",
      shelfLifeDays: 0,
      warnDays: 0,
      requireLotTracking: false,
      fifo: true,
      allowExpiredSale: false,
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })

  useEffect(() => {
    productDataRef.current = productData
  }, [productData])

  // Helper functions
  const getMeasureBaseUnit = (measureId: string) => {
    const measure = measures.find(m => m.id === measureId)
    return measure?.unit || "single"
  }





  const getMeasureName = (measureId: string) => {
    const measure = measures.find(m => m.id === measureId)
    return measure?.name || "Unknown Measure"
  }

  // Load product data when editing
  useEffect(() => {
    if (product && mode !== 'create') {
      // Merge defaults with incoming product to ensure newly added optional fields exist
      setProductData((prev) => withLocalIds({
        ...prev,
        ...product,
        barcodeFormat: (product as any).barcodeFormat ?? prev.barcodeFormat,
        barcodeAliases: Array.isArray((product as any).barcodeAliases) ? (product as any).barcodeAliases : (prev.barcodeAliases || []),
        expiration: {
          ...(prev as any).expiration,
          ...((product as any).expiration || {}),
          enabled: Boolean((product as any).expiration?.enabled),
        },
      } as Product))
      setTaxPercent(product.purchase?.taxPercent || 0)
      setSalesTaxPercent(product.sale?.taxPercent || 0)
    }
  }, [product, mode, withLocalIds])

  // Validation effect
  useEffect(() => {
    const hasDuplicatePurchase = checkDuplicatePurchaseUnits()
    setHasDuplicatePurchaseUnits(hasDuplicatePurchase)
    
    const hasDuplicateSales = checkDuplicateSalesUnits()
    setHasDuplicateSalesUnits(hasDuplicateSales)

    // Update validation errors
    setValidationErrors(prev => ({
      ...prev,
      duplicatePurchaseUnits: hasDuplicatePurchase ? "Duplicate supplier and measure combinations are not allowed" : undefined,
      duplicateSalesUnits: hasDuplicateSales ? "Duplicate sales measures are not allowed" : undefined,
    }))
  }, [productData.purchase?.units, productData.sale?.units])

  // Load courses
  useEffect(() => {
    const loadCourses = async () => {
      try {
        const courses = await fetchCourses()
        setCourseOptions(courses || [])
      } catch (error) {
        console.error("Error loading courses:", error)
      }
    }
    loadCourses()
  }, [fetchCourses])

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue)
  }

  const handleInputChange = (field: string, value: any) => {
    setProductData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  // --- Sales Division / Category / Subcategory linkage ---
  // `CategoryType` uses `salesDivisionId` + `parentCategoryId` (and optional `kind`).
  const getCategorySalesDivisionId = (c: any): string =>
    c?.salesDivisionId || c?.salesDivision || c?.parentSalesDivisionId || c?.parentDivisionId || ""
  const getSubcategoryParentCategoryId = (s: any): string =>
    s?.parentCategoryId || s?.parentCategory || s?.categoryId || ""

  const allCategoryOptions = useMemo(
    () => (categories || []).filter((c: any) => !c?.kind || c.kind === "Category"),
    [categories],
  )
  const allSubcategoryOptions = useMemo(
    () => (subcategories || []).filter((s: any) => !s?.kind || s.kind === "Subcategory"),
    [subcategories],
  )

  const filteredCategoryOptions = useMemo(() => {
    if (!productData.salesDivisionId) return allCategoryOptions
    return allCategoryOptions.filter((c: any) => getCategorySalesDivisionId(c) === productData.salesDivisionId)
  }, [allCategoryOptions, productData.salesDivisionId])

  const filteredSubcategoryOptions = useMemo(() => {
    return allSubcategoryOptions.filter((s: any) => {
      if (productData.categoryId) return getSubcategoryParentCategoryId(s) === productData.categoryId
      if (productData.salesDivisionId) {
        const parent = allCategoryOptions.find((c: any) => c.id === getSubcategoryParentCategoryId(s))
        return getCategorySalesDivisionId(parent) === productData.salesDivisionId
      }
      return true
    })
  }, [allSubcategoryOptions, allCategoryOptions, productData.categoryId, productData.salesDivisionId])

  const handleNestedInputChange = (section: string, field: string, value: any) => {
    setProductData(prev => ({
      ...prev,
      [section]: {
        ...(prev[section as keyof Product] as any || {}),
        [field]: value
      }
    }))
  }

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setImageFile(file)
      const reader = new FileReader()
      reader.onload = (e) => {
        setProductData(prev => ({
          ...prev,
          image: e.target?.result as string
        }))
      }
      reader.readAsDataURL(file)
    }
  }

  const handleSubmit = (event?: React.FormEvent) => {
    if (event) {
      event.preventDefault()
    }
    
    console.log("🔍 TabbedProductForm: handleSubmit called")
    console.log("🔍 TabbedProductForm: Current product data:", productData)
    console.log("🔍 TabbedProductForm: Form mode:", mode)
    
    // Validation
    const errors: any = {}
    if (!productData.name.trim()) {
      errors.name = "Product name is required"
    }
    
    // Check purchase price - could be in price field or first unit's price
    const purchasePrice = productData.purchase?.price || productData.purchase?.units?.[0]?.price || 0
    if (purchasePrice < 0) {
      errors.purchasePrice = "Purchase price cannot be negative"
    }
    
    // Check sales price - could be in price field or first unit's price  
    const salesPrice = productData.sale?.price || productData.sale?.units?.[0]?.price || 0
    if (salesPrice < 0) {
      errors.salesPrice = "Sales price cannot be negative"
    }

    console.log("🔍 TabbedProductForm: Validation errors:", errors)
    console.log("🔍 TabbedProductForm: Validation error details:", JSON.stringify(errors, null, 2))
    console.log("🔍 TabbedProductForm: Product data for validation check:", {
      name: productData.name,
      nameLength: productData.name?.length,
      purchasePrice: productData.purchase?.price,
      salesPrice: productData.sale?.price,
      calculatedPurchasePrice: purchasePrice,
      calculatedSalesPrice: salesPrice,
      purchaseExists: !!productData.purchase,
      saleExists: !!productData.sale,
      purchaseUnits: productData.purchase?.units?.length || 0,
      saleUnits: productData.sale?.units?.length || 0,
      firstPurchaseUnitPrice: productData.purchase?.units?.[0]?.price,
      firstSaleUnitPrice: productData.sale?.units?.[0]?.price
    })

    if (Object.keys(errors).length > 0) {
      console.log("❌ TabbedProductForm: Validation failed, not saving")
      console.log("❌ TabbedProductForm: Specific validation failures:")
      Object.entries(errors).forEach(([field, error]) => {
        console.log(`   - ${field}: ${error}`)
      })
      setValidationErrors(errors)
      return
    }

    console.log("✅ TabbedProductForm: Validation passed, calling onSave")
    setValidationErrors({})
    const normalized = {
      ...productData,
      purchase: productData.purchase
        ? normalizePurchaseDefaults(productData.purchase as any)
        : productData.purchase,
    }
    onSave(normalized as Product)
    console.log("✅ TabbedProductForm: onSave called successfully")
  }

  // Expose submit function to parent component (modal)
  useImperativeHandle(ref, () => ({
    submit: () => handleSubmit()
  }))

  const isReadOnly = mode === 'view'

  const addBarcodeAlias = useCallback((raw: string) => {
    const next = safeTrim(raw)
    if (!next) return
    setProductData((prev: any) => {
      return { ...prev, barcodeAliases: mergeBarcodeAlias(prev.barcodeAliases, next) }
    })
  }, [])

  const removeBarcodeAlias = useCallback((alias: string) => {
    setProductData((prev: any) => {
      return { ...prev, barcodeAliases: removeBarcodeAliasValue(prev.barcodeAliases, alias) }
    })
  }, [])

  const generateBarcodeFromSku = useCallback(() => {
    setProductData((prev: any) => applyGenerateBarcodeFromSku(prev))
  }, [])

  const showRecipeTab = ["prepped-item", "choice", "recipe"].includes(productData.type)
  const showPurchaseTab = !["prepped-item", "choice", "recipe"].includes(productData.type)
  const showSalesTab = productData.type !== "purchase-only"

  const tabOrder = useMemo(() => {
    const base = [
      { key: "basic", label: "Basic Information" },
      { key: "barcoding", label: "Barcoding" },
      { key: "expiration", label: "Expiration" },
    ] as Array<{ key: string; label: string }>
    if (showPurchaseTab) base.push({ key: "purchase", label: "Purchase Details" })
    if (showSalesTab) base.push({ key: "sales", label: "Sales Details" })
    if (showRecipeTab) base.push({ key: "recipe", label: "Recipe Details" })
    base.push({ key: "financial", label: "Financial Details" })
    return base
  }, [showRecipeTab, showPurchaseTab, showSalesTab])

  const tabIndex = useMemo(() => {
    const map: Record<string, number> = {}
    tabOrder.forEach((t, i) => (map[t.key] = i))
    return map
  }, [tabOrder])

  // If the current tab disappears (e.g. switching to "purchase-only"), keep tabValue in range.
  useEffect(() => {
    setTabValue((prev) => {
      if (prev < 0) return 0
      if (prev >= tabOrder.length) return Math.max(0, tabOrder.length - 1)
      return prev
    })
  }, [tabOrder.length])

  return (
    <Box sx={{ width: '100%', maxWidth: '1200px' }}>
      <Paper
        elevation={0}
        sx={{
          mb: 4,
          bgcolor: "transparent",
          border: "none",
        }}
      >
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="product tabs"
          sx={{ borderBottom: 1, borderColor: "divider" }}
        >
          {tabOrder.map((t) => (
            <Tab key={t.key} label={t.label} />
          ))}
        </Tabs>

        <form onSubmit={handleSubmit}>
          {/* Basic Information Tab */}
          <TabPanel value={tabValue} index={tabIndex.basic}>
            <Grid container spacing={3}>
              <Grid item xs={12} md={4} sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                {productData.image ? (
                  <Box sx={{ mb: 2, position: "relative" }}>
                    <img
                      src={productData.image}
                      alt={productData.name}
                      style={{
                        width: "200px",
                        height: "200px",
                        objectFit: "cover",
                        borderRadius: "8px",
                        border: "1px solid #ddd",
                      }}
                    />
                  </Box>
                ) : (
                  <Box
                    sx={{
                      width: "200px",
                      height: "200px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "2px dashed #ddd",
                      borderRadius: "8px",
                      mb: 2,
                      backgroundColor: "#f9f9f9",
                    }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      No Image
                    </Typography>
                  </Box>
                )}
                
                {!isReadOnly && (
                  <Button
                    variant="outlined"
                    component="label"
                    startIcon={<CloudUploadIcon />}
                    sx={{ mt: 1 }}
                  >
                    Upload Image
                    <input
                      type="file"
                      hidden
                      accept="image/*"
                      onChange={handleImageUpload}
                    />
                  </Button>
                )}
              </Grid>

              <Grid item xs={12} md={8}>
                <Grid container spacing={2}>
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      label="Product Name"
                      value={productData.name}
                      onChange={(e) => handleInputChange('name', e.target.value)}
                      error={!!validationErrors.name}
                      helperText={validationErrors.name}
                      disabled={isReadOnly}
                      required
                    />
                  </Grid>
                  
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      label="Description"
                      value={productData.description}
                      onChange={(e) => handleInputChange('description', e.target.value)}
                      multiline
                      rows={3}
                      disabled={isReadOnly}
                    />
                  </Grid>

                  <Grid item xs={12}>
                    <FormControl component="fieldset">
                      <FormLabel component="legend">Product Type</FormLabel>
                      <RadioGroup
                        row
                        value={productData.type}
                        onChange={(e) => handleInputChange('type', e.target.value)}
                      >
                        <FormControlLabel value="purchase-only" control={<Radio />} label="Purchase Only" disabled={isReadOnly} />
                        <FormControlLabel value="purchase-sell" control={<Radio />} label="Purchase & Sell" disabled={isReadOnly} />
                        <FormControlLabel value="prepped-item" control={<Radio />} label="Prepped Item" disabled={isReadOnly} />
                        <FormControlLabel value="choice" control={<Radio />} label="Choice" disabled={isReadOnly} />
                        <FormControlLabel value="recipe" control={<Radio />} label="Recipe" disabled={isReadOnly} />
                      </RadioGroup>
                    </FormControl>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Autocomplete
                      freeSolo
                      selectOnFocus
                      clearOnBlur
                      handleHomeEndKeys
                      options={(salesDivisions || []) as any[]}
                      filterOptions={(options, params) => {
                        const filtered = filterByName(options as any[], params.inputValue)
                        const input = String(params.inputValue || "").trim()
                        if (input) {
                          const exists = (options || []).some(
                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                          )
                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                        }
                        return filtered
                      }}
                      getOptionLabel={(option: any) => {
                        if (typeof option === "string") return option
                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                        return option?.name || ""
                      }}
                      value={(salesDivisions || []).find((d: any) => d.id === productData.salesDivisionId) || null}
                      renderOption={renderAutocompleteOption}
                      onChange={(_, newValue: any) => {
                        if (isReadOnly) return
                        if (typeof newValue === "string") {
                          const name = newValue.trim()
                          if (name) openQuickCreate("SaleDivision", name)
                          return
                        }
                        if (newValue && typeof newValue === "object" && newValue.__create) {
                          const name = String(newValue.inputValue || "").trim()
                          if (name) openQuickCreate("SaleDivision", name)
                          return
                        }
                        const salesDivisionId = String(newValue?.id || "")
                        setProductData((prev) => ({
                          ...prev,
                          salesDivisionId,
                          categoryId: "",
                          subcategoryId: "",
                        }))
                      }}
                      disabled={isReadOnly}
                      renderInput={(params) => <TextField {...params} label="Sales Division" />}
                      isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                    />
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Autocomplete
                      freeSolo
                      selectOnFocus
                      clearOnBlur
                      handleHomeEndKeys
                      options={filteredCategoryOptions as any[]}
                      filterOptions={(options, params) => {
                        const filtered = filterByName(options as any[], params.inputValue)
                        const input = String(params.inputValue || "").trim()
                        if (input) {
                          const exists = (options || []).some(
                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                          )
                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                        }
                        return filtered
                      }}
                      getOptionLabel={(option: any) => {
                        if (typeof option === "string") return option
                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                        return option?.name || ""
                      }}
                      value={allCategoryOptions.find((c: any) => c.id === productData.categoryId) || null}
                      renderOption={renderAutocompleteOption}
                      onChange={(_, newValue: any) => {
                        if (isReadOnly) return
                        if (typeof newValue === "string") {
                          const name = newValue.trim()
                          if (name) openQuickCreate("Category", name)
                          return
                        }
                        if (newValue && typeof newValue === "object" && newValue.__create) {
                          const name = String(newValue.inputValue || "").trim()
                          if (name) openQuickCreate("Category", name)
                          return
                        }
                        const categoryId = String(newValue?.id || "")
                        setProductData((prev) => {
                          if (!categoryId) return { ...prev, categoryId: "", subcategoryId: "" }
                          const category = allCategoryOptions.find((c: any) => c.id === categoryId)
                          return {
                            ...prev,
                            categoryId,
                            subcategoryId: "",
                            // Upward autofill
                            salesDivisionId: getCategorySalesDivisionId(category) || prev.salesDivisionId,
                          }
                        })
                      }}
                      disabled={isReadOnly}
                      renderInput={(params) => <TextField {...params} label="Category" />}
                      isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                      key={`cat-${productData.salesDivisionId}`}
                    />
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Autocomplete
                      freeSolo
                      selectOnFocus
                      clearOnBlur
                      handleHomeEndKeys
                      options={filteredSubcategoryOptions as any[]}
                      filterOptions={(options, params) => {
                        const filtered = filterByName(options as any[], params.inputValue)
                        const input = String(params.inputValue || "").trim()
                        if (input) {
                          const exists = (options || []).some(
                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                          )
                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                        }
                        return filtered
                      }}
                      getOptionLabel={(option: any) => {
                        if (typeof option === "string") return option
                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                        return option?.name || ""
                      }}
                      value={allSubcategoryOptions.find((s: any) => s.id === productData.subcategoryId) || null}
                      renderOption={renderAutocompleteOption}
                      onChange={(_, newValue: any) => {
                        if (isReadOnly) return
                        if (typeof newValue === "string") {
                          const name = newValue.trim()
                          if (name) openQuickCreate("Subcategory", name)
                          return
                        }
                        if (newValue && typeof newValue === "object" && newValue.__create) {
                          const name = String(newValue.inputValue || "").trim()
                          if (name) openQuickCreate("Subcategory", name)
                          return
                        }
                        const subcategoryId = String(newValue?.id || "")
                        setProductData((prev) => {
                          if (!subcategoryId) return { ...prev, subcategoryId: "" }
                          const sub = allSubcategoryOptions.find((s: any) => s.id === subcategoryId)
                          const categoryId = getSubcategoryParentCategoryId(sub) || prev.categoryId
                          const category = allCategoryOptions.find((c: any) => c.id === categoryId)
                          return {
                            ...prev,
                            subcategoryId,
                            // Upward autofill
                            categoryId,
                            salesDivisionId: getCategorySalesDivisionId(category) || prev.salesDivisionId,
                          }
                        })
                      }}
                      disabled={isReadOnly}
                      renderInput={(params) => <TextField {...params} label="Subcategory" />}
                      isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                      key={`subcat-${productData.categoryId}-${productData.salesDivisionId}`}
                    />
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Autocomplete
                      freeSolo
                      selectOnFocus
                      clearOnBlur
                      handleHomeEndKeys
                      options={courseOptions || []}
                      filterOptions={(options, params) => {
                        const filtered = filterByName(options as any[], params.inputValue)
                        const input = String(params.inputValue || "").trim()
                        if (input) {
                          const exists = (options || []).some(
                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                          )
                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                        }
                        return filtered
                      }}
                      getOptionLabel={(option: any) => {
                        if (typeof option === "string") return option
                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                        return option?.name || ""
                      }}
                      value={(courseOptions || []).find(c => c.id === productData.course) || null}
                      renderOption={renderAutocompleteOption}
                      onChange={(_, newValue: any) => {
                        if (isReadOnly) return
                        if (typeof newValue === "string") {
                          const name = newValue.trim()
                          if (name) openQuickCreate("Course", name)
                          return
                        }
                        if (newValue && typeof newValue === "object" && newValue.__create) {
                          const name = String(newValue.inputValue || "").trim()
                          if (name) openQuickCreate("Course", name)
                          return
                        }
                        handleInputChange("course", newValue?.id || "")
                      }}
                      disabled={isReadOnly}
                      renderInput={(params) => (
                        <TextField {...params} label="Course" />
                      )}
                      isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                    />
                  </Grid>

                </Grid>
              </Grid>
            </Grid>
          </TabPanel>

          {/* Barcoding Tab */}
          <TabPanel value={tabValue} index={tabIndex.barcoding}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                {/* Intentionally no tab header/description here (tab label already says "Barcoding"). */}
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="SKU"
                  value={productData.sku || ""}
                  onChange={(e) => handleInputChange("sku", e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <Box sx={{ display: "flex", gap: 1 }}>
                  <TextField
                    fullWidth
                    label="Primary barcode"
                    value={productData.barcode || ""}
                    onChange={(e) => handleInputChange("barcode", e.target.value)}
                    disabled={isReadOnly}
                  />
                  {!isReadOnly && (
                    <Button variant="outlined" onClick={generateBarcodeFromSku} sx={{ whiteSpace: "nowrap" }}>
                      Use SKU
                    </Button>
                  )}
                </Box>
              </Grid>

              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Barcode format</InputLabel>
                  <Select
                    value={(productData as any).barcodeFormat || "auto"}
                    label="Barcode format"
                    onChange={(e) => handleInputChange("barcodeFormat", e.target.value)}
                    disabled={isReadOnly}
                  >
                    <MenuItem value="auto">Auto</MenuItem>
                    <MenuItem value="EAN-13">EAN-13</MenuItem>
                    <MenuItem value="EAN-8">EAN-8</MenuItem>
                    <MenuItem value="UPC-A">UPC-A</MenuItem>
                    <MenuItem value="CODE-128">CODE-128</MenuItem>
                    <MenuItem value="CODE-39">CODE-39</MenuItem>
                    <MenuItem value="QR">QR</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Scan to add alias"
                  value={barcodeScanDraft}
                  onChange={(e) => setBarcodeScanDraft(e.target.value)}
                  disabled={isReadOnly}
                  onKeyDown={(e) => {
                    if (isReadOnly) return
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addBarcodeAlias(barcodeScanDraft)
                      setBarcodeScanDraft("")
                    }
                  }}
                  helperText="Most USB scanners type the code then press Enter."
                />
              </Grid>

              <Grid item xs={12}>
                <Divider sx={{ my: 1 }} />
              </Grid>

              <Grid item xs={12}>
                <Typography variant="subtitle1" sx={{ mb: 1 }}>
                  Barcode aliases
                </Typography>

                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 1 }}>
                  {((productData as any).barcodeAliases || []).length > 0 ? (
                    ((productData as any).barcodeAliases || []).map((alias: any) => (
                      <Chip
                        key={String(alias)}
                        label={String(alias)}
                        onDelete={isReadOnly ? undefined : () => removeBarcodeAlias(String(alias))}
                        variant="outlined"
                      />
                    ))
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      No aliases yet.
                    </Typography>
                  )}
                </Box>

                {!isReadOnly && (
                  <Box sx={{ display: "flex", gap: 1, maxWidth: 520 }}>
                    <TextField
                      fullWidth
                      label="Add alias"
                      value={barcodeAliasDraft}
                      onChange={(e) => setBarcodeAliasDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          addBarcodeAlias(barcodeAliasDraft)
                          setBarcodeAliasDraft("")
                        }
                      }}
                    />
                    <Button
                      variant="contained"
                      onClick={() => {
                        addBarcodeAlias(barcodeAliasDraft)
                        setBarcodeAliasDraft("")
                      }}
                      sx={{ whiteSpace: "nowrap" }}
                    >
                      Add
                    </Button>
                  </Box>
                )}
              </Grid>
            </Grid>
          </TabPanel>

          {/* Expiration Tab */}
          <TabPanel value={tabValue} index={tabIndex.expiration}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                {/* Intentionally no tab header/description here (tab label already says "Expiration"). */}
              </Grid>

              <Grid item xs={12}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean((productData as any).expiration?.enabled)}
                      onChange={(e) => {
                        const enabled = e.target.checked
                        setProductData((prev: any) => ({
                          ...prev,
                          expiration: {
                            ...(prev.expiration || {}),
                            enabled,
                          },
                        }))
                      }}
                      disabled={isReadOnly}
                    />
                  }
                  label="Enable expiration tracking"
                />
              </Grid>

              {Boolean((productData as any).expiration?.enabled) && (
                <>
                  <Grid item xs={12} md={4}>
                    <TextField
                      fullWidth
                      label="Expiry date"
                      type="date"
                      value={String((productData as any).expiration?.expiryDate || "")}
                      onChange={(e) => {
                        const expiryDate = e.target.value
                        setProductData((prev: any) => ({
                          ...prev,
                          expiration: { ...(prev.expiration || {}), expiryDate },
                        }))
                      }}
                      disabled={isReadOnly}
                      InputLabelProps={{ shrink: true }}
                      helperText="Used for expiring soon / expired reporting and alerts."
                    />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField
                      fullWidth
                      label="Default shelf life (days)"
                      type="number"
                      value={Number((productData as any).expiration?.shelfLifeDays || 0)}
                      onChange={(e) => {
                        const shelfLifeDays = Number(e.target.value) || 0
                        setProductData((prev: any) => ({
                          ...prev,
                          expiration: { ...(prev.expiration || {}), shelfLifeDays },
                        }))
                      }}
                      disabled={isReadOnly}
                      InputProps={{ inputProps: { min: 0, step: 1 } }}
                      helperText="Used as a default when receiving stock (if you track lots)."
                    />
                  </Grid>

                  <Grid item xs={12} md={4}>
                    <TextField
                      fullWidth
                      label="Warning threshold (days)"
                      type="number"
                      value={Number((productData as any).expiration?.warnDays || 0)}
                      onChange={(e) => {
                        const warnDays = Number(e.target.value) || 0
                        setProductData((prev: any) => ({
                          ...prev,
                          expiration: { ...(prev.expiration || {}), warnDays },
                        }))
                      }}
                      disabled={isReadOnly}
                      InputProps={{ inputProps: { min: 0, step: 1 } }}
                      helperText="When within this many days of expiry, flag as expiring soon."
                    />
                  </Grid>

                  <Grid item xs={12} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={Boolean((productData as any).expiration?.requireLotTracking)}
                          onChange={(e) => {
                            const requireLotTracking = e.target.checked
                            setProductData((prev: any) => ({
                              ...prev,
                              expiration: { ...(prev.expiration || {}), requireLotTracking },
                            }))
                          }}
                          disabled={isReadOnly}
                        />
                      }
                      label="Require lot/batch tracking"
                    />
                    <Typography variant="caption" color="text.secondary" display="block">
                      Enables per-lot expiry handling (FIFO/FEFO workflows can build on this).
                    </Typography>
                  </Grid>

                  <Grid item xs={12} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={Boolean((productData as any).expiration?.fifo)}
                          onChange={(e) => {
                            const fifo = e.target.checked
                            setProductData((prev: any) => ({
                              ...prev,
                              expiration: { ...(prev.expiration || {}), fifo },
                            }))
                          }}
                          disabled={isReadOnly}
                        />
                      }
                      label="Use FIFO defaults"
                    />
                  </Grid>

                  <Grid item xs={12} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={Boolean((productData as any).expiration?.allowExpiredSale)}
                          onChange={(e) => {
                            const allowExpiredSale = e.target.checked
                            setProductData((prev: any) => ({
                              ...prev,
                              expiration: { ...(prev.expiration || {}), allowExpiredSale },
                            }))
                          }}
                          disabled={isReadOnly}
                        />
                      }
                      label="Allow use/sale when expired"
                    />
                  </Grid>
                </>
              )}
            </Grid>
          </TabPanel>

          {/* Purchase Details Tab */}
          {showPurchaseTab && (
          <TabPanel value={tabValue} index={tabIndex.purchase}>
            <Grid container spacing={3}>

              {/* Purchase Units Section */}
              <Grid item xs={12}>
                {validationErrors.duplicatePurchaseUnits && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {validationErrors.duplicatePurchaseUnits}
                  </Alert>
                )}

                {/* Header row (desktop) */}
                {(productData.purchase?.units || []).length > 0 && (
                  <Box sx={{ px: 2, mb: 1, display: { xs: "none", sm: "block" } }}>
                    <Grid container spacing={2} alignItems="center">
                      <Grid item sm={1} sx={{ display: "flex", justifyContent: "center" }}>
                        <Typography variant="caption" color="text.secondary">
                          Default
                        </Typography>
                      </Grid>
                      <Grid item sm={3} />
                      <Grid item sm={3} />
                      <Grid item sm={2} />
                      <Grid item sm={2} />
                      <Grid item sm={1} />
                    </Grid>
                  </Box>
                )}

                {(productData.purchase?.units || []).map((unit: any, index) => (
                  <Paper
                    key={unit.__localId || index}
                    elevation={0}
                    sx={{
                      p: 2,
                      mb: 2,
                      bgcolor: "transparent",
                      border: "none",
                    }}
                  >
                    <Grid container spacing={2} alignItems="center">
                      <Grid item xs={12} sm={1} sx={{ display: "flex", justifyContent: { xs: "flex-start", sm: "center" } }}>
                        <Radio
                          checked={isPurchaseUnitDefault(productData.purchase, unit)}
                          onChange={() => {
                            setProductData((prev) => ({
                              ...prev,
                              purchase: normalizePurchaseDefaults({
                                ...prev.purchase!,
                                defaultMeasure: unit.measure,
                                defaultSupplier: unit.supplierId,
                              })!,
                            }))
                          }}
                          disabled={isReadOnly}
                        />
                      </Grid>

                      <Grid item xs={12} sm={3}>
                        <Autocomplete
                          freeSolo
                          selectOnFocus
                          clearOnBlur
                          handleHomeEndKeys
                          options={suppliers || []}
                          filterOptions={(options, params) => {
                            const filtered = filterByName(options as any[], params.inputValue)
                            const input = String(params.inputValue || "").trim()
                            if (input) {
                              const exists = (options || []).some(
                                (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                              )
                              if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add \"${input}\"` })
                            }
                            return filtered
                          }}
                          getOptionLabel={(option: any) => {
                            if (typeof option === "string") return option
                            if (option?.__create) return String(option?.name || option?.inputValue || "")
                            return option?.name || ""
                          }}
                          value={(suppliers || []).find((s: any) => s.id === unit.supplierId) || null}
                          renderOption={renderAutocompleteOption}
                          onChange={(_, newValue: any) => {
                            if (isReadOnly) return
                            if (typeof newValue === "string") {
                              const name = newValue.trim()
                              if (name) openSupplierCreate(name, { target: "purchaseUnit", unitIndex: index })
                              return
                            }
                            if (newValue && typeof newValue === "object" && newValue.__create) {
                              const name = String(newValue.inputValue || "").trim()
                              if (name) openSupplierCreate(name, { target: "purchaseUnit", unitIndex: index })
                              return
                            }
                            updatePurchaseUnit(index, "supplierId", newValue?.id || "")
                          }}
                          disabled={isReadOnly}
                          renderInput={(params) => <TextField {...params} label="Supplier" size="small" fullWidth />}
                          isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                        />
                      </Grid>

                      <Grid item xs={12} sm={3}>
                        <Autocomplete
                          freeSolo
                          selectOnFocus
                          clearOnBlur
                          handleHomeEndKeys
                          options={measures || []}
                          filterOptions={(options, params) => {
                            const filtered = filterByName(options as any[], params.inputValue)
                            const input = String(params.inputValue || "").trim()
                            if (input) {
                              const exists = (options || []).some(
                                (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                              )
                              if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                            }
                            return filtered
                          }}
                          getOptionLabel={(option: any) => {
                            if (typeof option === "string") return option
                            if (option?.__create) return String(option?.name || option?.inputValue || "")
                            return option?.name || ""
                          }}
                          value={(measures || []).find((m: any) => m.id === unit.measure) || null}
                          renderOption={renderAutocompleteOption}
                          onChange={(_, newValue: any) => {
                            if (isReadOnly) return
                            if (typeof newValue === "string") {
                              const name = newValue.trim()
                              if (name) openMeasureCreate(name, { target: "purchaseUnit", unitIndex: index })
                              return
                            }
                            if (newValue && typeof newValue === "object" && newValue.__create) {
                              const name = String(newValue.inputValue || "").trim()
                              if (name) openMeasureCreate(name, { target: "purchaseUnit", unitIndex: index })
                              return
                            }
                            updatePurchaseUnit(index, "measure", newValue?.id || "")
                          }}
                          disabled={isReadOnly}
                          renderInput={(params) => <TextField {...params} label="Measure" size="small" fullWidth />}
                          isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                        />
                      </Grid>

                      <Grid item xs={12} sm={2}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Quantity"
                          type="number"
                          value={unit.quantity === 0 ? "" : (unit.quantity ?? 1)}
                          onChange={(e) => {
                            const raw = e.target.value
                            if (raw === "") {
                              updatePurchaseUnit(index, "quantity", 0)
                            } else {
                              updatePurchaseUnit(index, "quantity", parseFloat(raw) || 0)
                            }
                          }}
                          onBlur={() => {
                            if (unit.quantity === 0) updatePurchaseUnit(index, "quantity", 1)
                          }}
                          disabled={isReadOnly}
                        />
                      </Grid>

                      <Grid item xs={12} sm={2}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Price"
                          type="number"
                          value={unit.price === 0 ? "" : (unit.price ?? "")}
                          onChange={(e) => {
                            const raw = e.target.value
                            updatePurchaseUnit(index, "price", raw === "" ? 0 : (parseFloat(raw) || 0))
                          }}
                          InputProps={{
                            startAdornment: <InputAdornment position="start">£</InputAdornment>,
                          }}
                          disabled={isReadOnly}
                        />
                      </Grid>

                      <Grid item xs={12} sm={1}>
                        {!isReadOnly && (
                          <IconButton
                            color="error"
                            onClick={() => removePurchaseUnit(index)}
                            size="small"
                          >
                            <DeleteIcon />
                          </IconButton>
                        )}
                      </Grid>
                    </Grid>
                  </Paper>
                ))}

                {!isReadOnly && (
                  <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                    <Button variant="outlined" startIcon={<AddIcon />} onClick={addPurchaseUnit} size="small">
                      Add Unit
                    </Button>
                  </Box>
                )}
              </Grid>
            </Grid>
          </TabPanel>
          )}

          {/* Sales Details Tab */}
          {showSalesTab && (
          <TabPanel value={tabValue} index={tabIndex.sales}>
            <Grid container spacing={3}>
              {/* Sales Units Section */}
              <Grid item xs={12}>
                {validationErrors.duplicateSalesUnits && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {validationErrors.duplicateSalesUnits}
                  </Alert>
                )}

                {/* Header row (desktop) */}
                {(productData.sale?.units || []).length > 0 && (
                  <Box sx={{ px: 2, mb: 1, display: { xs: "none", sm: "block" } }}>
                    <Grid container spacing={2} alignItems="center">
                      <Grid item sm={1} sx={{ display: "flex", justifyContent: "center" }}>
                        <Typography variant="caption" color="text.secondary">
                          Default
                        </Typography>
                      </Grid>
                      <Grid item sm={5} />
                      <Grid item sm={4} />
                      <Grid item sm={1} />
                    </Grid>
                  </Box>
                )}

                {(productData.sale?.units || []).map((unit: any, index) => (
                  <Paper
                    key={unit.__localId || index}
                    elevation={0}
                    sx={{
                      p: 2,
                      mb: 2,
                      bgcolor: "transparent",
                      border: "none",
                    }}
                  >
                    <Grid container spacing={2} alignItems="center">
                      <Grid item xs={12} sm={1} sx={{ display: "flex", justifyContent: { xs: "flex-start", sm: "center" } }}>
                        <Radio
                          checked={productData.sale?.defaultMeasure === unit.measure}
                          onChange={() => {
                            setProductData(prev => ({
                              ...prev,
                              sale: {
                                ...prev.sale!,
                                defaultMeasure: unit.measure
                              }
                            }))
                          }}
                          disabled={isReadOnly}
                        />
                      </Grid>

                      <Grid item xs={12} sm={5}>
                        <Autocomplete
                          freeSolo
                          selectOnFocus
                          clearOnBlur
                          handleHomeEndKeys
                          options={measures || []}
                          filterOptions={(options, params) => {
                            const filtered = filterByName(options as any[], params.inputValue)
                            const input = String(params.inputValue || "").trim()
                            if (input) {
                              const exists = (options || []).some(
                                (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                              )
                              if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                            }
                            return filtered
                          }}
                          getOptionLabel={(option: any) => {
                            if (typeof option === "string") return option
                            if (option?.__create) return String(option?.name || option?.inputValue || "")
                            return option?.name || ""
                          }}
                          value={(measures || []).find((m: any) => m.id === unit.measure) || null}
                          renderOption={renderAutocompleteOption}
                          onChange={(_, newValue: any) => {
                            if (isReadOnly) return
                            if (typeof newValue === "string") {
                              const name = newValue.trim()
                              if (name) openMeasureCreate(name, { target: "salesUnit", unitIndex: index })
                              return
                            }
                            if (newValue && typeof newValue === "object" && newValue.__create) {
                              const name = String(newValue.inputValue || "").trim()
                              if (name) openMeasureCreate(name, { target: "salesUnit", unitIndex: index })
                              return
                            }
                            updateSalesUnit(index, "measure", newValue?.id || "")
                          }}
                          disabled={isReadOnly}
                          renderInput={(params) => <TextField {...params} label="Measure" size="small" fullWidth />}
                          isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                        />
                      </Grid>

                      <Grid item xs={12} sm={4}>
                        <TextField
                          fullWidth
                          size="small"
                          label="Price"
                          type="number"
                          value={unit.price === 0 ? "" : (unit.price ?? "")}
                          onChange={(e) => {
                            const raw = e.target.value
                            updateSalesUnit(index, "price", raw === "" ? 0 : (parseFloat(raw) || 0))
                          }}
                          InputProps={{
                            startAdornment: <InputAdornment position="start">£</InputAdornment>,
                          }}
                          disabled={isReadOnly}
                        />
                      </Grid>

                      <Grid item xs={12} sm={1}>
                        {!isReadOnly && (
                          <IconButton
                            color="error"
                            onClick={() => removeSalesUnit(index)}
                            size="small"
                          >
                            <DeleteIcon />
                          </IconButton>
                        )}
                      </Grid>
                    </Grid>
                  </Paper>
                ))}

                {!isReadOnly && (
                  <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                    <Button variant="outlined" startIcon={<AddIcon />} onClick={addSalesUnit} size="small">
                      Add Unit
                    </Button>
                  </Box>
                )}
              </Grid>
            </Grid>
          </TabPanel>
          )}

          {/* Recipe Details Tab - Conditional */}
          {showRecipeTab && (
            <TabPanel value={tabValue} index={tabIndex.recipe}>
              {productData.type !== "prepped-item" && productData.sale?.units && productData.sale.units.length > 0 ? (
                <Box sx={{ width: "100%" }}>
                  <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 3 }}>
                    <Tabs
                      value={recipeMeasureTab}
                      onChange={(_e, newValue) => setRecipeMeasureTab(newValue)}
                      aria-label="recipe measure tabs"
                    >
                      {productData.sale.units.map((unit, index) => {
                        const measure = measures.find((m) => m.id === unit.measure)
                        const isDefault = unit.measure === productData.sale?.defaultMeasure
                        return (
                          <Tab
                            key={(unit as any).__localId || index}
                            label={
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                {measure?.name || `Unit ${index + 1}`}
                                {isDefault && <Chip label="Default" size="small" color="primary" sx={{ ml: 0.5 }} />}
                              </Box>
                            }
                            id={`recipe-tab-${index}`}
                            aria-controls={`recipe-tabpanel-${index}`}
                          />
                        )
                      })}
                    </Tabs>
                  </Box>

                  {productData.sale.units.map((unit, unitIndex) => (
                    <div
                      key={(unit as any).__localId || unitIndex}
                      role="tabpanel"
                      hidden={recipeMeasureTab !== unitIndex}
                      id={`recipe-tabpanel-${unitIndex}`}
                      aria-labelledby={`recipe-tab-${unitIndex}`}
                    >
                      {recipeMeasureTab === unitIndex && (
                        <Box>
                          {/* Ingredients for this specific unit */}
                          {unit.recipe?.ingredients && unit.recipe.ingredients.length > 0 ? (
                            unit.recipe.ingredients.map((ingredient: any, ingredientIndex: number) => (
                              <Paper
                                key={ingredient.__localId || ingredientIndex}
                                elevation={0}
                                sx={{
                                  mb: 2,
                                  p: 2,
                                  bgcolor: "transparent",
                                  border: "none",
                                }}
                              >
                                <Grid container spacing={2} alignItems="center">
                                  <Grid item xs={12} md={5}>
                                    <Autocomplete
                                      freeSolo
                                      selectOnFocus
                                      clearOnBlur
                                      handleHomeEndKeys
                                      options={ingredientProductOptions}
                                      filterOptions={(options, params) => {
                                        const filtered = limitOptions(filterByName(options as any[], params.inputValue), 75)
                                        const input = String(params.inputValue || "").trim()
                                        if (input) {
                                          const exists = (options || []).some(
                                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                                          )
                                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                                        }
                                        return filtered
                                      }}
                                      getOptionLabel={(option: any) => {
                                        if (typeof option === "string") return option
                                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                                        return option?.name || ""
                                      }}
                                      value={(ingredientProductOptions || []).find((p: any) => p.id === ingredient.itemId) || null}
                                      renderOption={renderAutocompleteOption}
                                      onChange={(_, newValue: any) => {
                                        if (isReadOnly) return
                                        if (typeof newValue === "string") {
                                          const name = newValue.trim()
                                          if (name) openProductCreate(name, { target: "recipeIngredient", ingredientUnitIndex: unitIndex, ingredientIndex })
                                          return
                                        }
                                        if (newValue && typeof newValue === "object" && newValue.__create) {
                                          const name = String(newValue.inputValue || "").trim()
                                          if (name) openProductCreate(name, { target: "recipeIngredient", ingredientUnitIndex: unitIndex, ingredientIndex })
                                          return
                                        }
                                        updateIngredient(unitIndex, ingredientIndex, "itemId", newValue?.id || "")
                                      }}
                                      disabled={isReadOnly}
                                      renderInput={(params) => <TextField {...params} label="Ingredient" fullWidth />}
                                      isOptionEqualToValue={(option: any, value: any) => option?.id === value?.id}
                                    />
                                  </Grid>

                                  <Grid item xs={6} md={3}>
                                    <Autocomplete
                                      freeSolo
                                      selectOnFocus
                                      clearOnBlur
                                      handleHomeEndKeys
                                      options={measures || []}
                                      filterOptions={(options, params) => {
                                        const filtered = filterByName(options as any[], params.inputValue)
                                        const input = String(params.inputValue || "").trim()
                                        if (input) {
                                          const exists = (options || []).some(
                                            (o: any) => String(o?.name || "").trim().toLowerCase() === input.toLowerCase(),
                                          )
                                          if (!exists) filtered.push({ __create: true, inputValue: input, name: `Add "${input}"` })
                                        }
                                        return filtered
                                      }}
                                      getOptionLabel={(option: any) => {
                                        if (typeof option === "string") return option
                                        if (option?.__create) return String(option?.name || option?.inputValue || "")
                                        return option?.name || ""
                                      }}
                                      value={(measures || []).find((m) => m.id === ingredient.measure) || null}
                                      renderOption={renderAutocompleteOption}
                                      onChange={(_, newValue: any) => {
                                        if (isReadOnly) return
                                        if (typeof newValue === "string") {
                                          const name = newValue.trim()
                                          if (name) {
                                            openMeasureCreate(name, {
                                              target: "recipeIngredient",
                                              ingredientUnitIndex: unitIndex,
                                              ingredientIndex,
                                            })
                                          }
                                          return
                                        }
                                        if (newValue && typeof newValue === "object" && newValue.__create) {
                                          const name = String(newValue.inputValue || "").trim()
                                          if (name) {
                                            openMeasureCreate(name, {
                                              target: "recipeIngredient",
                                              ingredientUnitIndex: unitIndex,
                                              ingredientIndex,
                                            })
                                          }
                                          return
                                        }
                                        updateIngredient(unitIndex, ingredientIndex, "measure", newValue?.id || "")
                                      }}
                                      disabled={isReadOnly}
                                      renderInput={(params) => <TextField {...params} label="Measure" fullWidth />}
                                      isOptionEqualToValue={(option, value) => option.id === value.id}
                                    />
                                  </Grid>

                                  <Grid item xs={6} md={3}>
                                    <TextField
                                      label="Quantity"
                                      type="number"
                                      fullWidth
                                      value={ingredient.quantity === 0 ? "" : (ingredient.quantity ?? "")}
                                      onChange={(e) => {
                                        const raw = e.target.value
                                        updateIngredient(unitIndex, ingredientIndex, "quantity", raw === "" ? 0 : (Number(raw) || 0))
                                      }}
                                      InputProps={{
                                        inputProps: { min: 0, step: 0.01 },
                                      }}
                                      disabled={isReadOnly}
                                    />
                                  </Grid>

                                  <Grid item xs={12} md={1}>
                                    {!isReadOnly && (
                                      <IconButton color="error" onClick={() => removeIngredient(unitIndex, ingredientIndex)}>
                                        <DeleteIcon />
                                      </IconButton>
                                    )}
                                  </Grid>
                                </Grid>
                              </Paper>
                            ))
                          ) : (
                            <Box sx={{ p: 3, textAlign: 'center', bgcolor: 'grey.50', borderRadius: 1, mb: 2 }}>
                              <Typography variant="body2" color="text.secondary">
                                No ingredients added yet for this unit
                              </Typography>
                            </Box>
                          )}

                          {!isReadOnly && (
                            <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                              <Button
                                variant="outlined"
                                startIcon={<AddIcon />}
                                onClick={() => addIngredient(unitIndex)}
                                size="small"
                              >
                                Add Ingredient
                              </Button>
                            </Box>
                          )}

                        </Box>
                      )}
                    </div>
                  ))}
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {productData.type === "prepped-item"
                    ? "Prepped items don't require sales measures."
                    : "Please add sales units in the Sales Details tab first."}
                </Typography>
              )}
            </TabPanel>
          )}

          {/* Financial Details Tab - Conditional */}
          {productData.type !== "prepped-item" && (
            <TabPanel value={tabValue} index={tabIndex.financial}>
              <Typography variant="h6" gutterBottom>
                Financial Details
              </Typography>

              {/* Financial Summary Section */}
              <Paper sx={{ mb: 3, p: 3 }}>
                <Typography variant="h6" gutterBottom>
                  Financial Summary
                </Typography>
                <Grid container spacing={3}>
                  {/* Purchase Information */}
                  <Grid item xs={12} md={6}>
                    <Typography variant="subtitle1" gutterBottom color="primary">
                      Purchase Information
                    </Typography>
                    {productData.purchase?.units && productData.purchase.units.length > 0 ? (
                      <>
                        <Typography variant="body2" color="text.secondary">
                          Default Purchase Price
                        </Typography>
                        <Typography variant="h6" gutterBottom>
                          £{(productData.purchase.units[0]?.price || 0).toFixed(2)}
                        </Typography>

                        <Typography variant="body2" color="text.secondary">
                          Default Purchase Measure
                        </Typography>
                        <Typography variant="body1" gutterBottom>
                          {getMeasureName(productData.purchase.units[0]?.measure || "")}
                        </Typography>

                        <Typography variant="body2" color="text.secondary">
                          Cost per Base Unit
                        </Typography>
                        <Typography variant="body1" gutterBottom>
                          £{calculatedCostPerBaseUnit.toFixed(4)}
                        </Typography>
                      </>
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        No purchase units configured
                      </Typography>
                    )}
                  </Grid>

                  {/* Sales Information */}
                  <Grid item xs={12} md={6}>
                    <Typography variant="subtitle1" gutterBottom color="secondary">
                      Sales Information
                    </Typography>
                    {productData.type !== "purchase-only" && productData.sale?.units && productData.sale.units.length > 0 ? (
                      <>
                        <Typography variant="body2" color="text.secondary">
                          Default Sales Price
                        </Typography>
                        <Typography variant="h6" gutterBottom>
                          £{(productData.sale.units[0]?.price || 0).toFixed(2)}
                        </Typography>

                        <Typography variant="body2" color="text.secondary">
                          Default Sales Measure
                        </Typography>
                        <Typography variant="body1" gutterBottom>
                          {getMeasureName(productData.sale.units[0]?.measure || "")}
                        </Typography>
                      </>
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        {productData.type === "purchase-only" ? "Purchase-only product" : "No sales units configured"}
                      </Typography>
                    )}
                  </Grid>

                  {/* Profit Analysis */}
                  {productData.type === "purchase-sell" && 
                   productData.purchase?.units && productData.purchase.units.length > 0 &&
                   productData.sale?.units && productData.sale.units.length > 0 && (
                    <>
                      <Grid item xs={12} md={4}>
                        <Typography variant="body2" color="text.secondary">
                          Gross Profit (per base unit)
                        </Typography>
                        <Typography variant="h6" color={calculatedGrossProfit >= 0 ? "success.main" : "error.main"}>
                          £{calculatedGrossProfit.toFixed(4)}
                        </Typography>
                      </Grid>

                      <Grid item xs={12} md={4}>
                        <Typography variant="body2" color="text.secondary">
                          Profit Margin
                        </Typography>
                        <Typography variant="h6" color={calculatedProfitMargin >= 0 ? "success.main" : "error.main"}>
                          {calculatedProfitMargin.toFixed(2)}%
                        </Typography>
                      </Grid>

                      <Grid item xs={12} md={4}>
                        <Typography variant="body2" color="text.secondary">
                          Base Unit Comparison
                        </Typography>
                        <Typography variant="body1">
                          {getMeasureBaseUnit(productData.purchase.units[0]?.measure || "")} vs{" "}
                          {getMeasureBaseUnit(productData.sale.units[0]?.measure || "")}
                        </Typography>
                      </Grid>
                    </>
                  )}
                </Grid>
              </Paper>

              {/* Tax Configuration */}
              <Grid container spacing={3}>
                {productData.type !== "recipe" && productData.type !== "choice" && (
                  <Grid item xs={12} md={6}>
                    <TextField
                      label="Purchase Tax Percentage"
                      type="number"
                      value={taxPercent === 0 ? "" : taxPercent}
                      onChange={(e) => {
                        const raw = e.target.value
                        const value = raw === "" ? 0 : (parseFloat(raw) || 0)
                        setTaxPercent(value)
                        handleNestedInputChange('purchase', 'taxPercent', value)
                      }}
                      onBlur={(e) => {
                        if (e.target.value === "") {
                          setTaxPercent(0)
                          handleNestedInputChange("purchase", "taxPercent", 0)
                        }
                      }}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">%</InputAdornment>,
                        inputProps: { min: 0, max: 100, step: 0.1 },
                      }}
                      fullWidth
                      helperText="Tax percentage applied to purchases"
                      disabled={isReadOnly}
                    />
                  </Grid>
                )}

                {productData.type !== "purchase-only" && (
                  <Grid item xs={12} md={6}>
                    <TextField
                      label="Sales Tax Percentage"
                      type="number"
                      value={salesTaxPercent === 0 ? "" : salesTaxPercent}
                      onChange={(e) => {
                        const raw = e.target.value
                        const value = raw === "" ? 0 : (parseFloat(raw) || 0)
                        setSalesTaxPercent(value)
                        handleNestedInputChange('sale', 'taxPercent', value)
                      }}
                      onBlur={(e) => {
                        if (e.target.value === "") {
                          setSalesTaxPercent(0)
                          handleNestedInputChange("sale", "taxPercent", 0)
                        }
                      }}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">%</InputAdornment>,
                        inputProps: { min: 0, max: 100, step: 0.1 },
                      }}
                      fullWidth
                      helperText="Tax percentage applied to sales"
                      disabled={isReadOnly}
                    />
                  </Grid>
                )}
              </Grid>
            </TabPanel>
          )}

        </form>
      </Paper>

      {/* Quick create modal (uses management-page forms) */}
      <CRUDModal
        open={quickCreateOpen}
        onClose={(reason) => {
          setQuickCreateOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = closeQuickCreate
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose(reason)
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "tabbedProductFormModal1",
          crudMode: "create",
          itemLabel: `QuickCreate:${quickCreateKind}`,
        }}
        title={
          quickCreateKind === "Measure"
            ? "Create Measure"
            : quickCreateKind === "Course"
              ? "Create Course"
              : quickCreateKind === "Supplier"
                ? "Create Supplier"
                : quickCreateKind === "Product"
                  ? "Create Product"
              : "Create Category"
        }
        mode="create"
        onSave={quickCreateKind === "Product" ? handleQuickCreateProductSaveProxy : async () => {}}
        formRef={quickCreateKind === "Product" ? quickCreateProductFormRef : undefined}
        maxWidth={quickCreateKind === "Product" ? "lg" : undefined}
      >
        {quickCreateKind === "Measure" ? (
          <MeasureForm
            measure={quickCreateSeed}
            mode="create"
            onSave={handleQuickCreateMeasureSave}
            onFormDataChange={setQuickCreateFormData}
          />
        ) : quickCreateKind === "Course" ? (
          <CourseForm
            course={quickCreateSeed}
            mode="create"
            onSave={handleQuickCreateCourseSave}
            onFormDataChange={setQuickCreateFormData}
          />
        ) : quickCreateKind === "Supplier" ? (
          <SupplierForm
            supplier={quickCreateSeed}
            mode="create"
            onSave={handleQuickCreateSupplierSave}
            onFormDataChange={setQuickCreateFormData}
          />
        ) : quickCreateKind === "Product" ? (
          <TabbedProductForm
            ref={quickCreateProductFormRef}
            product={quickCreateSeed}
            mode="create"
            onSave={handleQuickCreateProductSave}
          />
        ) : (
          <CategoryForm
            category={quickCreateSeed}
            mode="create"
            onSave={handleQuickCreateCategorySave}
            onFormDataChange={setQuickCreateFormData}
          />
        )}
      </CRUDModal>
    </Box>
  )
})

TabbedProductForm.displayName = 'TabbedProductForm'

export default TabbedProductForm
