"use client"

import React, { useImperativeHandle, useState, useEffect } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  Chip,
  Checkbox,
  FormControlLabel,
  Divider,
  Tabs,
  Tab,
  Autocomplete,
  Button,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Radio,
} from '@mui/material'
import {
  Person as PersonIcon,
  Business as BusinessIcon,
  AccountBalance as AccountIcon,
  Receipt as ReceiptIcon,
  LocationOn as LocationIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  AccountBalanceWallet as BankIcon,
  Add as AddIcon,
  Delete as DeleteIcon,
} from '@mui/icons-material'
import FormSection from '../../reusable/FormSection'
import { useFinance } from '../../../../backend/context/FinanceContext'
import type { Contact, ContactPerson, BankAccount, Account, TaxRate, Currency } from '../../../../backend/interfaces/Finance'
import { blankNumberValue, numberFieldValue } from '../../../pages/finance/financeUi'

const splitStreet = (street?: string): [string, string, string] => {
  const lines = (street || '').split('\n')
  return [lines[0] || '', lines[1] || '', lines[2] || '']
}

const joinStreet = (...lines: string[]): string => lines.map((line) => line.trim()).filter(Boolean).join('\n')

interface ContactFormProps {
  contact?: Contact | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} {...other}>
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  )
}

export interface ContactFormHandle {
  submit: () => void
}

const ContactForm = React.forwardRef<ContactFormHandle, ContactFormProps>(({
  contact,
  mode,
  onSave
}, ref) => {
  const { state: financeState } = useFinance()
  const [activeTab, setActiveTab] = useState(0)
  const [billingSameAsPrimary, setBillingSameAsPrimary] = useState(true)
  const [shippingSameAsPrimary, setShippingSameAsPrimary] = useState(true)

  const [formData, setFormData] = useState({
    name: '',
    type: 'customer' as Contact['type'],
    companyName: '',
    firstName: '',
    lastName: '',
    contactPerson: '',
    contactPeople: [] as ContactPerson[],
    email: '',
    phone: '',
    mobile: '',
    website: '',
    // Address
    addressStreet: '',
    addressStreet2: '',
    addressStreet3: '',
    addressCity: '',
    addressState: '',
    addressPostalCode: '',
    addressCountry: '',
    // Billing Address
    billingAddressStreet: '',
    billingAddressStreet2: '',
    billingAddressStreet3: '',
    billingAddressCity: '',
    billingAddressState: '',
    billingAddressPostalCode: '',
    billingAddressCountry: '',
    // Shipping Address
    shippingAddressStreet: '',
    shippingAddressStreet2: '',
    shippingAddressStreet3: '',
    shippingAddressCity: '',
    shippingAddressState: '',
    shippingAddressPostalCode: '',
    shippingAddressCountry: '',
    // Tax & Legal
    taxNumber: '',
    vatNumber: '',
    // Financial
    paymentTerms: 30,
    creditLimit: 0,
    discount: 0,
    currency: 'GBP',
    defaultAccountId: '',
    defaultTaxRateId: '',
    // Bank Details
    bankAccounts: [] as BankAccount[],
    // Status
    isActive: true,
    isArchived: false,
    // Notes
    notes: '',
    tags: [] as string[],
  })

  // Update form data when contact prop changes
  useEffect(() => {
    if (contact) {
      setFormData({
        name: contact.name || '',
        type: contact.type || 'customer',
        companyName: contact.companyName || '',
        firstName: contact.firstName || '',
        lastName: contact.lastName || '',
        contactPerson: contact.contactPerson || '',
        contactPeople: contact.contactPeople || [],
        email: contact.email || '',
        phone: contact.phone || '',
        mobile: contact.mobile || '',
        website: contact.website || '',
        addressStreet: splitStreet(contact.address?.street)[0],
        addressStreet2: splitStreet(contact.address?.street)[1],
        addressStreet3: splitStreet(contact.address?.street)[2],
        addressCity: contact.address?.city || '',
        addressState: contact.address?.state || '',
        addressPostalCode: contact.address?.postalCode || '',
        addressCountry: contact.address?.country || '',
        billingAddressStreet: splitStreet(contact.billingAddress?.street)[0],
        billingAddressStreet2: splitStreet(contact.billingAddress?.street)[1],
        billingAddressStreet3: splitStreet(contact.billingAddress?.street)[2],
        billingAddressCity: contact.billingAddress?.city || '',
        billingAddressState: contact.billingAddress?.state || '',
        billingAddressPostalCode: contact.billingAddress?.postalCode || '',
        billingAddressCountry: contact.billingAddress?.country || '',
        shippingAddressStreet: splitStreet(contact.shippingAddress?.street)[0],
        shippingAddressStreet2: splitStreet(contact.shippingAddress?.street)[1],
        shippingAddressStreet3: splitStreet(contact.shippingAddress?.street)[2],
        shippingAddressCity: contact.shippingAddress?.city || '',
        shippingAddressState: contact.shippingAddress?.state || '',
        shippingAddressPostalCode: contact.shippingAddress?.postalCode || '',
        shippingAddressCountry: contact.shippingAddress?.country || '',
        taxNumber: contact.taxNumber || '',
        vatNumber: contact.vatNumber || '',
        paymentTerms: contact.paymentTerms || 30,
        creditLimit: contact.creditLimit || 0,
        discount: contact.discount || 0,
        currency: contact.currency || 'GBP',
        defaultAccountId: contact.defaultAccountId || '',
        defaultTaxRateId: contact.defaultTaxRateId || '',
        bankAccounts: contact.bankAccounts && contact.bankAccounts.length > 0
          ? contact.bankAccounts
          : (contact.bankDetails && (contact.bankDetails.accountNumber || contact.bankDetails.iban)
              ? [{
                  id: `bank_${Date.now()}`,
                  accountName: contact.bankDetails.accountName || '',
                  bankName: contact.bankDetails.bankName || '',
                  accountNumber: contact.bankDetails.accountNumber || '',
                  sortCode: contact.bankDetails.sortCode || '',
                  iban: contact.bankDetails.iban || '',
                  swiftCode: contact.bankDetails.swiftCode || '',
                }]
              : []),
        isActive: contact.isActive !== false,
        isArchived: contact.isArchived || false,
        notes: contact.notes || '',
        tags: contact.tags || [],
      })
      setBillingSameAsPrimary(!contact.billingAddress?.street && !contact.billingAddress?.city)
      setShippingSameAsPrimary(!contact.shippingAddress?.street && !contact.shippingAddress?.city)
    }
  }, [contact])

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleAddContactPerson = () => {
    setFormData(prev => ({
      ...prev,
      contactPeople: [
        ...prev.contactPeople,
        {
          id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          firstName: '',
          lastName: '',
          phone: '',
          email: '',
          isDefault: prev.contactPeople.length === 0,
        },
      ],
    }))
  }

  const handleUpdateContactPerson = (id: string, field: keyof ContactPerson, value: any) => {
    setFormData(prev => ({
      ...prev,
      contactPeople: prev.contactPeople.map(person =>
        person.id === id ? { ...person, [field]: value } : person
      ),
    }))
  }

  const handleSetDefaultContactPerson = (id: string) => {
    setFormData(prev => ({
      ...prev,
      contactPeople: prev.contactPeople.map(person => ({
        ...person,
        isDefault: person.id === id,
      })),
    }))
  }

  const handleRemoveContactPerson = (id: string) => {
    setFormData(prev => {
      const remaining = prev.contactPeople.filter(person => person.id !== id)
      if (remaining.length > 0 && !remaining.some(person => person.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true }
      }
      return { ...prev, contactPeople: remaining }
    })
  }

  const handleAddBankAccount = () => {
    setFormData(prev => ({
      ...prev,
      bankAccounts: [
        ...prev.bankAccounts,
        {
          id: `bank_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          accountName: '',
          bankName: '',
          accountNumber: '',
          sortCode: '',
          iban: '',
          swiftCode: '',
        },
      ],
    }))
  }

  const handleUpdateBankAccount = (id: string, field: keyof BankAccount, value: any) => {
    setFormData(prev => ({
      ...prev,
      bankAccounts: prev.bankAccounts.map(account =>
        account.id === id ? { ...account, [field]: value } : account
      ),
    }))
  }

  const handleRemoveBankAccount = (id: string) => {
    setFormData(prev => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter(account => account.id !== id),
    }))
  }

  const handleSubmit = () => {
    if (!formData.name) {
      alert('Please fill in required field: Name')
      return
    }

    const defaultPerson = formData.contactPeople.find((person) => person.isDefault) || formData.contactPeople[0]
    const resolvedEmail = formData.email || defaultPerson?.email || ''
    const resolvedPhone = formData.phone || defaultPerson?.phone || ''

    const submissionData: Partial<Contact> = {
      name: formData.name,
      type: formData.type,
      companyName: formData.companyName || undefined,
      firstName: formData.firstName || undefined,
      lastName: formData.lastName || undefined,
      contactPerson: formData.contactPerson || undefined,
      contactPeople: formData.contactPeople.length > 0 ? formData.contactPeople : undefined,
      email: resolvedEmail,
      phone: resolvedPhone || undefined,
      mobile: formData.mobile || undefined,
      website: formData.website || undefined,
      address: (formData.addressStreet || formData.addressCity) ? {
        street: joinStreet(formData.addressStreet, formData.addressStreet2, formData.addressStreet3),
        city: formData.addressCity,
        state: formData.addressState,
        postalCode: formData.addressPostalCode,
        country: formData.addressCountry,
      } : undefined,
      billingAddress: billingSameAsPrimary
        ? ((formData.addressStreet || formData.addressCity) ? {
            street: joinStreet(formData.addressStreet, formData.addressStreet2, formData.addressStreet3),
            city: formData.addressCity,
            state: formData.addressState,
            postalCode: formData.addressPostalCode,
            country: formData.addressCountry,
          } : undefined)
        : ((formData.billingAddressStreet || formData.billingAddressCity) ? {
            street: joinStreet(formData.billingAddressStreet, formData.billingAddressStreet2, formData.billingAddressStreet3),
            city: formData.billingAddressCity,
            state: formData.billingAddressState,
            postalCode: formData.billingAddressPostalCode,
            country: formData.billingAddressCountry,
          } : undefined),
      shippingAddress: shippingSameAsPrimary
        ? ((formData.addressStreet || formData.addressCity) ? {
            street: joinStreet(formData.addressStreet, formData.addressStreet2, formData.addressStreet3),
            city: formData.addressCity,
            state: formData.addressState,
            postalCode: formData.addressPostalCode,
            country: formData.addressCountry,
          } : undefined)
        : ((formData.shippingAddressStreet || formData.shippingAddressCity) ? {
            street: joinStreet(formData.shippingAddressStreet, formData.shippingAddressStreet2, formData.shippingAddressStreet3),
            city: formData.shippingAddressCity,
            state: formData.shippingAddressState,
            postalCode: formData.shippingAddressPostalCode,
            country: formData.shippingAddressCountry,
          } : undefined),
      taxNumber: formData.taxNumber || undefined,
      vatNumber: formData.vatNumber || undefined,
      paymentTerms: formData.paymentTerms,
      creditLimit: formData.creditLimit || undefined,
      discount: formData.discount || undefined,
      currency: formData.currency,
      defaultAccountId: formData.defaultAccountId || undefined,
      defaultTaxRateId: formData.defaultTaxRateId || undefined,
      bankAccounts: formData.bankAccounts.length > 0 ? formData.bankAccounts : undefined,
      bankDetails: formData.bankAccounts.length > 0 ? {
        accountName: formData.bankAccounts[0].accountName || undefined,
        accountNumber: formData.bankAccounts[0].accountNumber || undefined,
        sortCode: formData.bankAccounts[0].sortCode || undefined,
        iban: formData.bankAccounts[0].iban || undefined,
        swiftCode: formData.bankAccounts[0].swiftCode || undefined,
        bankName: formData.bankAccounts[0].bankName || undefined,
      } : undefined,
      isActive: formData.isActive,
      isArchived: formData.isArchived,
      notes: formData.notes || undefined,
      tags: formData.tags.length > 0 ? formData.tags : undefined,
      createdAt: contact?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    onSave(submissionData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  const accounts = financeState.accounts || []
  const taxRates = financeState.taxRates || []
  const currencies = financeState.currencies?.length > 0 ? financeState.currencies : [
    { code: 'GBP', name: 'British Pound', symbol: '£', rate: 1, isBase: true, lastUpdated: new Date().toISOString(), status: 'active' as const },
    { code: 'USD', name: 'US Dollar', symbol: '$', rate: 1, isBase: false, lastUpdated: new Date().toISOString(), status: 'active' as const },
    { code: 'EUR', name: 'Euro', symbol: '€', rate: 1, isBase: false, lastUpdated: new Date().toISOString(), status: 'active' as const },
  ]

  return (
    <Box sx={{ width: '100%' }}>
      <Tabs value={activeTab} onChange={(_, newValue) => setActiveTab(newValue)} sx={{ mb: 2 }}>
        <Tab icon={<PersonIcon />} label="Basic Info" />
        <Tab icon={<LocationIcon />} label="Addresses" />
        <Tab icon={<AccountIcon />} label="Financial" />
      </Tabs>

      <TabPanel value={activeTab} index={0}>
        <Grid container spacing={3}>
          {/* Row 1: Name, Company Name, Type */}
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Name *"
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              required
              disabled={isReadOnly}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Company Name"
              value={formData.companyName}
              onChange={(e) => handleChange('companyName', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth required disabled={isReadOnly}>
              <InputLabel>Type</InputLabel>
              <Select
                value={formData.type}
                onChange={(e) => handleChange('type', e.target.value)}
                label="Type"
              >
                <MenuItem value="customer">Customer</MenuItem>
                <MenuItem value="supplier">Supplier</MenuItem>
                <MenuItem value="both">Customer & Supplier</MenuItem>
                <MenuItem value="employee">Employee</MenuItem>
                <MenuItem value="other">Other</MenuItem>
              </Select>
            </FormControl>
          </Grid>

          {/* Row 2: Phone, Website */}
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Phone"
              value={formData.phone}
              onChange={(e) => handleChange('phone', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Website"
              value={formData.website}
              onChange={(e) => handleChange('website', e.target.value)}
              disabled={isReadOnly}
              placeholder="https://"
            />
          </Grid>

          {/* Row 3: Tax Number, VAT Number */}
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Tax Number"
              value={formData.taxNumber}
              onChange={(e) => handleChange('taxNumber', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="VAT Number"
              value={formData.vatNumber}
              onChange={(e) => handleChange('vatNumber', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>

          {/* Row 4: Notes */}
          <Grid item xs={12}>
            <TextField
              fullWidth
              label="Notes"
              multiline
              rows={3}
              value={formData.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              disabled={isReadOnly}
            />
          </Grid>

          {/* Contact People */}
          <Grid item xs={12}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>First Name</TableCell>
                    <TableCell>Last Name</TableCell>
                    <TableCell>Phone</TableCell>
                    <TableCell>Email</TableCell>
                    <TableCell align="center">Default</TableCell>
                    {!isReadOnly && <TableCell align="center" />}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {formData.contactPeople.map((person) => (
                      <TableRow key={person.id}>
                        <TableCell>
                          <TextField
                            variant="standard"
                            fullWidth
                            value={person.firstName || ''}
                            onChange={(e) => handleUpdateContactPerson(person.id, 'firstName', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            variant="standard"
                            fullWidth
                            value={person.lastName || ''}
                            onChange={(e) => handleUpdateContactPerson(person.id, 'lastName', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            variant="standard"
                            fullWidth
                            value={person.phone || ''}
                            onChange={(e) => handleUpdateContactPerson(person.id, 'phone', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            variant="standard"
                            fullWidth
                            type="email"
                            value={person.email || ''}
                            onChange={(e) => handleUpdateContactPerson(person.id, 'email', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </TableCell>
                        <TableCell align="center">
                          <Radio
                            checked={!!person.isDefault}
                            onChange={() => handleSetDefaultContactPerson(person.id)}
                            disabled={isReadOnly}
                          />
                        </TableCell>
                        {!isReadOnly && (
                          <TableCell align="center">
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => handleRemoveContactPerson(person.id)}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </TableContainer>
            {!isReadOnly && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<AddIcon />}
                  onClick={handleAddContactPerson}
                >
                  Add Contact Person
                </Button>
              </Box>
            )}
          </Grid>
        </Grid>
      </TabPanel>

      <TabPanel value={activeTab} index={1}>
        <FormSection title="Primary Address" icon={<LocationIcon />}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Street Address Line 1"
                value={formData.addressStreet}
                onChange={(e) => handleChange('addressStreet', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Street Address Line 2"
                value={formData.addressStreet2}
                onChange={(e) => handleChange('addressStreet2', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Street Address Line 3"
                value={formData.addressStreet3}
                onChange={(e) => handleChange('addressStreet3', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="City"
                value={formData.addressCity}
                onChange={(e) => handleChange('addressCity', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="State/Province"
                value={formData.addressState}
                onChange={(e) => handleChange('addressState', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Postal Code"
                value={formData.addressPostalCode}
                onChange={(e) => handleChange('addressPostalCode', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Country"
                value={formData.addressCountry}
                onChange={(e) => handleChange('addressCountry', e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
          </Grid>
        </FormSection>

        <FormSection
          title="Billing Address"
          icon={<ReceiptIcon />}
          headerAction={
            <FormControlLabel
              sx={{ mr: 0 }}
              control={
                <Checkbox
                  checked={billingSameAsPrimary}
                  onChange={(e) => setBillingSameAsPrimary(e.target.checked)}
                  disabled={isReadOnly}
                />
              }
              label="Same as primary"
            />
          }
        >
          {!billingSameAsPrimary && (
            <Grid container spacing={3}>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 1"
                  value={formData.billingAddressStreet}
                  onChange={(e) => handleChange('billingAddressStreet', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 2"
                  value={formData.billingAddressStreet2}
                  onChange={(e) => handleChange('billingAddressStreet2', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 3"
                  value={formData.billingAddressStreet3}
                  onChange={(e) => handleChange('billingAddressStreet3', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="City"
                  value={formData.billingAddressCity}
                  onChange={(e) => handleChange('billingAddressCity', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="State/Province"
                  value={formData.billingAddressState}
                  onChange={(e) => handleChange('billingAddressState', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Postal Code"
                  value={formData.billingAddressPostalCode}
                  onChange={(e) => handleChange('billingAddressPostalCode', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Country"
                  value={formData.billingAddressCountry}
                  onChange={(e) => handleChange('billingAddressCountry', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
            </Grid>
          )}
        </FormSection>

        <FormSection
          title="Shipping Address"
          icon={<LocationIcon />}
          headerAction={
            <FormControlLabel
              sx={{ mr: 0 }}
              control={
                <Checkbox
                  checked={shippingSameAsPrimary}
                  onChange={(e) => setShippingSameAsPrimary(e.target.checked)}
                  disabled={isReadOnly}
                />
              }
              label="Same as primary"
            />
          }
        >
          {!shippingSameAsPrimary && (
            <Grid container spacing={3}>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 1"
                  value={formData.shippingAddressStreet}
                  onChange={(e) => handleChange('shippingAddressStreet', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 2"
                  value={formData.shippingAddressStreet2}
                  onChange={(e) => handleChange('shippingAddressStreet2', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Street Address Line 3"
                  value={formData.shippingAddressStreet3}
                  onChange={(e) => handleChange('shippingAddressStreet3', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="City"
                  value={formData.shippingAddressCity}
                  onChange={(e) => handleChange('shippingAddressCity', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="State/Province"
                  value={formData.shippingAddressState}
                  onChange={(e) => handleChange('shippingAddressState', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Postal Code"
                  value={formData.shippingAddressPostalCode}
                  onChange={(e) => handleChange('shippingAddressPostalCode', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Country"
                  value={formData.shippingAddressCountry}
                  onChange={(e) => handleChange('shippingAddressCountry', e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
            </Grid>
          )}
        </FormSection>
      </TabPanel>

      <TabPanel value={activeTab} index={2}>
        <Box sx={{ mb: 3 }}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Payment Terms (days)"
                type="number"
                value={numberFieldValue(formData.paymentTerms)}
                onChange={(e) => handleChange('paymentTerms', blankNumberValue(e.target.value))}
                disabled={isReadOnly}
                inputProps={{ min: 0 }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Currency</InputLabel>
                <Select
                  value={formData.currency}
                  onChange={(e) => handleChange('currency', e.target.value)}
                  label="Currency"
                >
                  {currencies.map((curr) => (
                    <MenuItem key={curr.code} value={curr.code}>
                      {curr.code} - {curr.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Credit Limit"
                type="number"
                value={numberFieldValue(formData.creditLimit)}
                onChange={(e) => handleChange('creditLimit', blankNumberValue(e.target.value))}
                disabled={isReadOnly}
                inputProps={{ min: 0, step: 0.01 }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Discount (%)"
                type="number"
                value={numberFieldValue(formData.discount)}
                onChange={(e) => handleChange('discount', blankNumberValue(e.target.value))}
                disabled={isReadOnly}
                inputProps={{ min: 0, max: 100, step: 0.01 }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Default Account</InputLabel>
                <Select
                  value={formData.defaultAccountId}
                  onChange={(e) => handleChange('defaultAccountId', e.target.value)}
                  label="Default Account"
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {accounts.map((acc) => (
                    <MenuItem key={acc.id} value={acc.id}>
                      {acc.code} - {acc.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Default Tax Rate</InputLabel>
                <Select
                  value={formData.defaultTaxRateId}
                  onChange={(e) => handleChange('defaultTaxRateId', e.target.value)}
                  label="Default Tax Rate"
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {taxRates.map((tax) => (
                    <MenuItem key={tax.id} value={tax.id}>
                      {tax.name} ({tax.rate}%)
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </Box>

        <Box sx={{ mb: 3 }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Bank</TableCell>
                  <TableCell>Account Number</TableCell>
                  <TableCell>Sort Code</TableCell>
                  <TableCell>IBAN</TableCell>
                  <TableCell>SWIFT</TableCell>
                  {!isReadOnly && <TableCell align="center" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {formData.bankAccounts.map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.accountName || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'accountName', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.bankName || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'bankName', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.accountNumber || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'accountNumber', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.sortCode || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'sortCode', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="XX-XX-XX"
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.iban || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'iban', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          variant="standard"
                          fullWidth
                          value={account.swiftCode || ''}
                          onChange={(e) => handleUpdateBankAccount(account.id, 'swiftCode', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </TableCell>
                      {!isReadOnly && (
                        <TableCell align="center">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => handleRemoveBankAccount(account.id)}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </TableContainer>
          {!isReadOnly && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<AddIcon />}
                onClick={handleAddBankAccount}
              >
                Add Bank Account
              </Button>
            </Box>
          )}
        </Box>
      </TabPanel>

    </Box>
  )
})

ContactForm.displayName = "ContactForm"

export default ContactForm
