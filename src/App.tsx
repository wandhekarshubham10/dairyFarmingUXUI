import { useEffect, useMemo, useState } from 'react'
import { Alert, AppBar, Avatar, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Drawer, FormControlLabel, IconButton, MenuItem, Pagination, Paper, Snackbar, Stack, Tab, Tabs, Table, TableBody, TableCell, TableHead, TableRow, TextField, Toolbar, Typography, useMediaQuery } from '@mui/material'
import { AccountBalanceWalletOutlined, Add, AgricultureOutlined, AttachFileOutlined, AssignmentOutlined, BarChartOutlined, CalendarMonthOutlined, DashboardOutlined, DeleteOutline, EditOutlined, GrassOutlined, HealthAndSafetyOutlined, InfoOutlined, Inventory2Outlined, LogoutOutlined, MenuOutlined, NotificationsNoneOutlined, PeopleOutlined, PetsOutlined, PointOfSaleOutlined, ReceiptLongOutlined, SettingsOutlined, ShoppingCartOutlined, VaccinesOutlined } from '@mui/icons-material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { api, getOfflineQueueCount, syncOfflineQueue, type User } from './api'

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8) })
const registerSchema = z.object({ farm_name: z.string().min(2), manager_name: z.string().min(2), email: z.string().email(), mobile_number: z.string().min(10), password: z.string().min(8), confirm_password: z.string().min(8) }).refine((v) => v.password === v.confirm_password, { message: 'Passwords do not match', path: ['confirm_password'] })
type LoginValues = z.infer<typeof loginSchema>
type RegisterValues = z.infer<typeof registerSchema>

type Field = { key: string; label: string; type?: string; required?: boolean; options?: string[]; customKey?: string; editable?: boolean; minimum?: number; maximum?: number; maximum_length?: number; relation?: string; defaultValue?: unknown }
type Module = { key: string; label: string; icon: React.ReactNode; fields: Field[] }

function formatCell(value: unknown): string {
  if (value == null || value === '') return '—'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-')
    return `${day}/${month}/${year}`
  }
  if (typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)) return 'Related record'
  if (typeof value === 'number') return value.toLocaleString('en-IN')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

async function loadResourceReferences(moduleKey: string): Promise<Array<Record<string, string>>> {
  const pageSize = 100
  const firstPage = (await api.get(`/resources/${moduleKey}`, { params: { page: 1, page_size: pageSize } })).data
  const pages = Math.ceil(firstPage.total / pageSize)
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
      api.get(`/resources/${moduleKey}`, { params: { page: index + 2, page_size: pageSize } }),
    ),
  )
  return [
    ...firstPage.items,
    ...remaining.flatMap((response) => response.data.items),
  ] as Array<Record<string, string>>
}

type NotificationCategory =
  | 'calving'
  | 'veterinary_follow_up'
  | 'vaccination_due'
  | 'deworming_due'
  | 'medicine_expiry'
  | 'low_medicine_stock'
  | 'low_feed_stock'
  | 'insurance_expiry'
  | 'customer_payment_due'
type DateReminderCategory = Exclude<NotificationCategory, 'low_medicine_stock' | 'low_feed_stock'>
type NotificationPreferences = Record<NotificationCategory, boolean> & {
  days_before: Record<DateReminderCategory, number>
}

const notificationCategories: Array<{ key: NotificationCategory; label: string }> = [
  { key: 'calving', label: 'Calving' },
  { key: 'veterinary_follow_up', label: 'Veterinary follow-up' },
  { key: 'vaccination_due', label: 'Vaccination due' },
  { key: 'deworming_due', label: 'Deworming due' },
  { key: 'medicine_expiry', label: 'Medicine expiry' },
  { key: 'low_medicine_stock', label: 'Low medicine stock' },
  { key: 'low_feed_stock', label: 'Low feed stock' },
  { key: 'insurance_expiry', label: 'Insurance expiry' },
  { key: 'customer_payment_due', label: 'Customer payment due' },
]
const dateReminderCategories = new Set<DateReminderCategory>([
  'calving',
  'veterinary_follow_up',
  'vaccination_due',
  'deworming_due',
  'medicine_expiry',
  'insurance_expiry',
  'customer_payment_due',
])
const defaultNotificationPreferences: NotificationPreferences = {
  calving: true,
  veterinary_follow_up: true,
  vaccination_due: true,
  deworming_due: true,
  medicine_expiry: true,
  low_medicine_stock: true,
  low_feed_stock: true,
  insurance_expiry: true,
  customer_payment_due: true,
  days_before: {
    calving: 30,
    veterinary_follow_up: 30,
    vaccination_due: 30,
    deworming_due: 30,
    medicine_expiry: 30,
    insurance_expiry: 30,
    customer_payment_due: 30,
  },
}

const modules: Module[] = [
  { key: 'cattle', label: 'Cattle', icon: <PetsOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle ID', required: true }, { key: 'name', label: 'Name', required: true },
    { key: 'ear_tag_number', label: 'Ear tag' }, { key: 'type', label: 'Animal type', required: true, type: 'select', options: ['cow','buffalo','goat','sheep','other'] },
    { key: 'breed', label: 'Breed' }, { key: 'gender', label: 'Gender', required: true, type: 'select', options: ['male','female'] },
    { key: 'date_of_birth', label: 'Date of birth', type: 'date' }, { key: 'color', label: 'Color' },
    { key: 'weight_kg', label: 'Weight (kg)', type: 'number' }, { key: 'purchase_date', label: 'Purchase date', type: 'date' },
    { key: 'purchase_price', label: 'Purchase price (₹)', type: 'number' }, { key: 'insurance_expiry_date', label: 'Insurance expiry', type: 'date' }, { key: 'status', label: 'Status', required: true, type: 'select', options: ['active','pregnant','lactating','dry','under_treatment','sold','deceased'] },
    { key: 'notes', label: 'Notes', type: 'long' },
  ]},
  { key: 'milk', label: 'Milk Production', icon: <AgricultureOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle', required: true, relation: 'cattle' }, { key: 'date', label: 'Date', required: true, type: 'date' },
    { key: 'session', label: 'Session', required: true, type: 'select', options: ['morning','afternoon','evening'] },
    { key: 'quantity_litres', label: 'Quantity (litres)', required: true, type: 'number' },
    { key: 'fat_percentage', label: 'Fat %', type: 'number' }, { key: 'snf_percentage', label: 'SNF %', type: 'number' },
    { key: 'wastage_litres', label: 'Wastage (litres)', type: 'number' }, { key: 'calf_consumed_litres', label: 'Calf consumed (litres)', type: 'number' },
    { key: 'correction_reason', label: 'Correction reason' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'breeding', label: 'Breeding & Pregnancy', icon: <CalendarMonthOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle', required: true, relation: 'cattle' }, { key: 'heat_detection_date', label: 'Heat detection', required: true, type: 'date' },
    { key: 'insemination_date', label: 'Insemination date', type: 'date' },
    { key: 'breeding_method', label: 'Breeding method', required: true, type: 'select', options: ['artificial_insemination','natural'] },
    { key: 'bull_semen_details', label: 'Bull / semen details' },
    { key: 'status', label: 'Pregnancy status', required: true, type: 'select', options: ['pending','pregnant','failed','calved','dry_off'] },
    { key: 'pregnancy_confirmation_date', label: 'Pregnancy confirmation', type: 'date' },
    { key: 'actual_calving_date', label: 'Actual calving', type: 'date' },
    { key: 'failed_date', label: 'Failed pregnancy date', type: 'date' },
    { key: 'dry_off_date', label: 'Dry-off date', type: 'date' },
    { key: 'expected_calving_date', label: 'Expected calving', type: 'date' }, { key: 'veterinary_notes', label: 'Veterinary notes', type: 'long' },
  ]},
  { key: 'calving', label: 'Calving & Calves', icon: <PetsOutlined/>, fields: [
    { key: 'mother_cattle_id', label: 'Mother cattle', required: true, relation: 'cattle' }, { key: 'father_cattle_id', label: 'Father cattle', relation: 'cattle' },
    { key: 'calving_date', label: 'Calving date', required: true, type: 'date' }, { key: 'calf_name', label: 'Calf name' },
    { key: 'calf_gender', label: 'Calf gender', required: true, type: 'select', options: ['male','female'] },
    { key: 'calf_breed', label: 'Calf breed' }, { key: 'birth_weight_kg', label: 'Birth weight (kg)', type: 'number' },
    { key: 'calving_type', label: 'Calving type' }, { key: 'health_condition', label: 'Health condition' }, { key: 'notes', label: 'Notes', type: 'long' },
  ]},
  { key: 'health', label: 'Health & Veterinary', icon: <HealthAndSafetyOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle', required: true, relation: 'cattle' }, { key: 'date', label: 'Date', required: true, type: 'date' },
    { key: 'record_type', label: 'Record type', required: true, type: 'select', options: ['treatment','vaccination','deworming','vet_visit'] },
    { key: 'symptoms', label: 'Symptoms', type: 'long' }, { key: 'diagnosis', label: 'Diagnosis' }, { key: 'medicine', label: 'Medicine' },
    { key: 'dosage', label: 'Dosage' }, { key: 'treatment_start_date', label: 'Treatment start', type: 'date' },
    { key: 'treatment_end_date', label: 'Treatment end', type: 'date' }, { key: 'withdrawal_until', label: 'Vet-prescribed milk withdrawal until', type: 'date' },
    { key: 'veterinary_name', label: 'Veterinarian' }, { key: 'follow_up_date', label: 'Follow-up date', type: 'date' }, { key: 'next_due_date', label: 'Next vaccination / deworming date', type: 'date' }, { key: 'notes', label: 'Notes', type: 'long' },
  ]},
  { key: 'medicines', label: 'Medicines', icon: <VaccinesOutlined/>, fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'manufacturer', label: 'Manufacturer' }, { key: 'category', label: 'Category' },
    { key: 'batch_number', label: 'Batch number' }, { key: 'purchase_date', label: 'Purchase date', type: 'date' }, { key: 'expiry_date', label: 'Expiry date', type: 'date' },
    { key: 'quantity', label: 'Quantity', required: true, type: 'number' }, { key: 'minimum_stock', label: 'Minimum stock', type: 'number' },
    { key: 'unit', label: 'Unit', required: true }, { key: 'purchase_price', label: 'Purchase price (₹)', type: 'number' }, { key: 'storage_instructions', label: 'Storage instructions' },
  ]},
  { key: 'feed', label: 'Feed Stock', icon: <GrassOutlined/>, fields: [
    { key: 'name', label: 'Feed name', required: true }, { key: 'category', label: 'Category', required: true, type: 'select', options: ['green_fodder','dry_fodder','silage','cattle_feed','mineral_mixture','supplement','other'] },
    { key: 'unit', label: 'Unit', required: true }, { key: 'rate', label: 'Rate per unit (₹)', type: 'number' },
    { key: 'quantity', label: 'Available quantity', required: true, type: 'number' }, { key: 'minimum_stock', label: 'Minimum stock', type: 'number' },
  ]},
  { key: 'feed-records', label: 'Feed Records', icon: <GrassOutlined/>, fields: [
    { key: 'date', label: 'Date', required: true, type: 'date' }, { key: 'feed_item_id', label: 'Feed item', required: true, relation: 'feed' },
    { key: 'cattle_id', label: 'Cattle', relation: 'cattle' }, { key: 'group_name', label: 'Group' },
    { key: 'quantity', label: 'Quantity', required: true, type: 'number' }, { key: 'unit', label: 'Unit' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'inventory', label: 'Inventory', icon: <Inventory2Outlined/>, fields: [
    { key: 'name', label: 'Item', required: true }, { key: 'category', label: 'Category', required: true }, { key: 'unit', label: 'Unit', required: true },
    { key: 'quantity', label: 'Quantity', required: true, type: 'number' }, { key: 'minimum_stock', label: 'Minimum stock', type: 'number' },
    { key: 'rate', label: 'Rate (₹)', type: 'number' }, { key: 'expiry_date', label: 'Expiry date', type: 'date' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'suppliers', label: 'Suppliers', icon: <PeopleOutlined/>, fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile_number', label: 'Mobile' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'address', label: 'Address', type: 'long' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'customers', label: 'Customers', icon: <PeopleOutlined/>, fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile_number', label: 'Mobile' }, { key: 'address', label: 'Address', type: 'long' },
    { key: 'customer_type', label: 'Customer type' }, { key: 'milk_rate', label: 'Milk rate per litre (₹)', type: 'number' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'sales', label: 'Milk Sales', icon: <PointOfSaleOutlined/>, fields: [
    { key: 'customer_id', label: 'Customer', required: true, relation: 'customers' }, { key: 'sale_date', label: 'Sale date', required: true, type: 'date' },
    { key: 'quantity_litres', label: 'Quantity (litres)', required: true, type: 'number' },
    { key: 'rate_per_litre', label: 'Rate per litre (₹)', required: true, type: 'number' },
    { key: 'amount_paid', label: 'Amount paid (₹)', type: 'number' }, { key: 'payment_mode', label: 'Payment mode', type: 'select', options: ['cash','upi','bank_transfer','cheque','other'] }, { key: 'payment_date', label: 'Payment date', type: 'date' }, { key: 'payment_due_date', label: 'Payment due date', type: 'date' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'income', label: 'Income', icon: <AccountBalanceWalletOutlined/>, fields: [
    { key: 'date', label: 'Date', required: true, type: 'date' }, { key: 'category', label: 'Category', required: true },
    { key: 'amount', label: 'Amount (₹)', required: true, type: 'number' }, { key: 'description', label: 'Description' }, { key: 'reference_id', label: 'Reference ID' },
  ]},
  { key: 'expenses', label: 'Expenses', icon: <ReceiptLongOutlined/>, fields: [
    { key: 'date', label: 'Date', required: true, type: 'date' }, { key: 'category', label: 'Category', required: true },
    { key: 'amount', label: 'Amount (₹)', required: true, type: 'number' }, { key: 'description', label: 'Description' }, { key: 'reference_id', label: 'Reference ID' },
  ]},
  { key: 'staff', label: 'Staff', icon: <PeopleOutlined/>, fields: [
    { key: 'name', label: 'Employee name', required: true }, { key: 'mobile_number', label: 'Mobile', required: true },
    { key: 'address', label: 'Address', type: 'long' }, { key: 'joining_date', label: 'Joining date', required: true, type: 'date' },
    { key: 'salary', label: 'Salary (₹)', type: 'number' }, { key: 'job_role', label: 'Job role' }, { key: 'status', label: 'Status', required: true, type: 'select', options: ['active','inactive'] }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'attendance', label: 'Attendance', icon: <AssignmentOutlined/>, fields: [
    { key: 'staff_id', label: 'Staff member', required: true, relation: 'staff' }, { key: 'date', label: 'Date', required: true, type: 'date' },
    { key: 'status', label: 'Status', required: true, type: 'select', options: ['present','absent','leave'] }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'salary', label: 'Salary Records', icon: <AccountBalanceWalletOutlined/>, fields: [
    { key: 'staff_id', label: 'Staff member', required: true, relation: 'staff' }, { key: 'period', label: 'Pay period', required: true },
    { key: 'period_start', label: 'Period start', type: 'date' }, { key: 'period_end', label: 'Period end', type: 'date' },
    { key: 'gross_salary', label: 'Gross salary (₹)', required: true, type: 'number' }, { key: 'allowances', label: 'Allowances (₹)', type: 'number' },
    { key: 'deductions', label: 'Deductions (₹)', type: 'number' }, { key: 'advance_recovery', label: 'Advance recovery (₹)', type: 'number' },
    { key: 'net_salary', label: 'Net salary (₹)', required: true, type: 'number' }, { key: 'payment_date', label: 'Payment date', type: 'date' },
    { key: 'payment_mode', label: 'Payment mode', type: 'select', options: ['cash','bank','upi','cheque'] }, { key: 'notes', label: 'Notes', type: 'long' },
  ]},
  { key: 'salary-advances', label: 'Salary Advances', icon: <AccountBalanceWalletOutlined/>, fields: [
    { key: 'staff_id', label: 'Staff member', required: true, relation: 'staff' }, { key: 'advance_date', label: 'Advance date', required: true, type: 'date' },
    { key: 'amount', label: 'Amount (₹)', required: true, type: 'number' }, { key: 'recovery_month', label: 'Recovery month' },
    { key: 'recovered_amount', label: 'Recovered (₹)', type: 'number' }, { key: 'payment_mode', label: 'Payment mode', type: 'select', options: ['cash','bank','upi','cheque'] }, { key: 'notes', label: 'Notes', type: 'long' },
  ]},
  { key: 'purchases', label: 'Cattle Purchases', icon: <ShoppingCartOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle', required: true, relation: 'cattle' }, { key: 'purchase_date', label: 'Purchase date', required: true, type: 'date' },
    { key: 'purchase_price', label: 'Purchase price (₹)', required: true, type: 'number' }, { key: 'seller_name', label: 'Seller' }, { key: 'seller_contact', label: 'Seller contact' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'cattle-sales', label: 'Cattle Sales', icon: <PointOfSaleOutlined/>, fields: [
    { key: 'cattle_id', label: 'Cattle', required: true, relation: 'cattle' }, { key: 'sale_date', label: 'Sale date', required: true, type: 'date' },
    { key: 'sale_price', label: 'Sale price (₹)', required: true, type: 'number' }, { key: 'buyer_name', label: 'Buyer' }, { key: 'buyer_contact', label: 'Buyer contact' }, { key: 'notes', label: 'Notes' },
  ]},
  { key: 'notifications', label: 'Reminders', icon: <NotificationsNoneOutlined/>, fields: [
    { key: 'title', label: 'Title', required: true }, { key: 'message', label: 'Message', required: true, type: 'long' },
    { key: 'due_date', label: 'Due date', required: true, type: 'date' }, { key: 'category', label: 'Category', required: true },
  ]},
  { key: 'custom-fields', label: 'Custom Fields', icon: <SettingsOutlined/>, fields: [
    { key: 'module', label: 'Module key', required: true }, { key: 'key', label: 'Stable field key', required: true },
    { key: 'label', label: 'Display label', required: true }, { key: 'field_type', label: 'Field type', required: true, type: 'select', options: ['text','long_text','integer','decimal','currency','percentage','date','date_time','dropdown','multi_select','checkbox','radio','email','phone','url','image','file','formula','relationship'] },
    { key: 'required', label: 'Required', type: 'select', options: ['false','true'] }, { key: 'help_text', label: 'Help text' }, { key: 'options', label: 'Options (comma separated)' },
    { key: 'formula_expression', label: 'Formula expression (restricted fields)' }, { key: 'relation_module', label: 'Relationship module' }, { key: 'relation_field', label: 'Relationship display field' },
  ]},
]

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', px: 2, background: 'linear-gradient(145deg,#edf7f1 0%,#f7faf8 70%)' }}><Paper elevation={0} sx={{ width: '100%', maxWidth: 460, p: { xs: 3, sm: 4 }, border: '1px solid', borderColor: 'divider' }}><Stack alignItems="center" spacing={1} mb={3}><Avatar sx={{ bgcolor: 'primary.main', width: 56, height: 56 }}><PetsOutlined/></Avatar><Typography variant="h5" fontWeight={800}>{title}</Typography><Typography color="text.secondary">Dairy Farm Management</Typography></Stack>{children}</Paper></Box>
}

function LoginPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })
  const submit = async (values: LoginValues) => { setError(''); try { const { data } = await api.post('/auth/login', values); onLogin(data) } catch (error) { setError(error instanceof Error ? error.message : 'Unable to sign in') } }
  return <AuthCard title="Welcome back"><Box component="form" onSubmit={handleSubmit(submit)}><Stack spacing={2}>{error && <Alert severity="error">{error}</Alert>}<TextField label="Email" fullWidth {...register('email')} error={!!errors.email} helperText={errors.email?.message}/><TextField label="Password" type="password" fullWidth {...register('password')} error={!!errors.password} helperText={errors.password?.message}/><Button type="submit" variant="contained" disabled={isSubmitting}>{isSubmitting ? 'Signing in...' : 'Sign in'}</Button><Stack direction="row" justifyContent="space-between"><Button href="/forgot-password" size="small">Forgot password?</Button><Button href="/register" size="small">Create farm</Button></Stack></Stack></Box></AuthCard>
}

function RegisterPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema) })
  const submit = async (values: RegisterValues) => { setError(''); try { const { data } = await api.post('/auth/register', values); onLogin(data) } catch (error) { setError(error instanceof Error ? error.message : 'Registration failed') } }
  return <AuthCard title="Create your farm"><Box component="form" onSubmit={handleSubmit(submit)}><Stack spacing={1.5}>{error && <Alert severity="error">{error}</Alert>}<TextField label="Farm name" fullWidth {...register('farm_name')} error={!!errors.farm_name} helperText={errors.farm_name?.message}/><TextField label="Farm manager name" fullWidth {...register('manager_name')} error={!!errors.manager_name} helperText={errors.manager_name?.message}/><TextField label="Email" fullWidth {...register('email')} error={!!errors.email} helperText={errors.email?.message}/><TextField label="Mobile number" fullWidth {...register('mobile_number')} error={!!errors.mobile_number} helperText={errors.mobile_number?.message}/><TextField label="Password" type="password" fullWidth {...register('password')} error={!!errors.password} helperText={errors.password?.message}/><TextField label="Confirm password" type="password" fullWidth {...register('confirm_password')} error={!!errors.confirm_password} helperText={errors.confirm_password?.message}/><Button type="submit" variant="contained" disabled={isSubmitting}>{isSubmitting ? 'Creating...' : 'Create farm'}</Button><Button href="/login" size="small">Back to sign in</Button></Stack></Box></AuthCard>
}

function ForgotPasswordPage() {
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [email, setEmail] = useState('')
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setError(''); try { await api.post('/auth/forgot-password', { email }); setMessage('If the account exists, password reset instructions have been sent.') } catch { setError('Could not send reset instructions. Please try again later.') } }
  return <AuthCard title="Reset password"><Box component="form" onSubmit={submit}><Stack spacing={2}>{message && <Alert severity="success">{message}</Alert>}{error && <Alert severity="error">{error}</Alert>}<TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required/><Button type="submit" variant="contained">Send reset instructions</Button><Button href="/login" size="small">Back to sign in</Button></Stack></Box></AuthCard>
}

function ResetPasswordPage() {
  const [params] = useSearchParams()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const token = params.get('token') ?? ''
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    if (password.length < 8 || password !== confirmation || !token) {
      setError(!token ? 'This reset link is invalid.' : password !== confirmation ? 'Passwords do not match.' : 'Use at least 8 characters.')
      return
    }
    setSubmitting(true)
    try { await api.post('/auth/reset-password', { token, password }); setDone(true) }
    catch { setError('This reset link may be expired or invalid. Request a new one.') }
    finally { setSubmitting(false) }
  }
  return <AuthCard title="Choose a new password"><Box component="form" onSubmit={submit}><Stack spacing={2}>{done ? <Alert severity="success">Password updated. You can now sign in.</Alert> : <>{error && <Alert severity="error">{error}</Alert>}<TextField label="New password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required/><TextField label="Confirm new password" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required/><Button type="submit" variant="contained" disabled={submitting}>{submitting ? 'Updating...' : 'Reset password'}</Button></>}<Button href="/login" size="small">Back to sign in</Button></Stack></Box></AuthCard>
}

function DashboardPage({ user }: { user: User }) {
  const query = useQuery({ queryKey: ['dashboard'], queryFn: async () => (await api.get('/dashboard/summary')).data })
  const stats = query.data
  const metrics = [
    ['Total cattle', stats?.total_cattle, 'animals'],
    ['Today’s milk', stats ? `${stats.today_milk_litres} L` : undefined, 'today'],
    ['Today’s milk sales', stats ? `₹${stats.today_sales_inr.toLocaleString('en-IN')}` : undefined, 'today'],
    ['Pregnant cattle', stats?.pregnant_cattle, 'animals'],
    ['Monthly milk', stats ? `${stats.monthly_milk_litres} L` : undefined, 'this month'],
    ['Monthly income', stats ? `₹${stats.monthly_income_inr.toLocaleString('en-IN')}` : undefined, 'this month'],
    ['Monthly expenses', stats ? `₹${stats.monthly_expenses_inr.toLocaleString('en-IN')}` : undefined, 'this month'],
    ['Profit / loss', stats ? `₹${stats.monthly_profit_inr.toLocaleString('en-IN')}` : undefined, 'this month'],
    ['Upcoming calving', stats?.upcoming_calving, 'next 30 days'],
    ['Vaccinations due', stats?.upcoming_vaccinations, 'next 30 days'],
  ]
  return <Stack spacing={3}><Box><Typography variant="h4" fontWeight={800}>Good morning, {user.name}</Typography><Typography color="text.secondary">{user.role === 'admin' ? 'Farm Manager' : 'Viewer'} workspace · data from your farm</Typography></Box>{query.isError && <Alert severity="error">Dashboard data could not be loaded. Check the backend connection.</Alert>}{query.isLoading ? <Box sx={{ py: 8, textAlign: 'center' }}><CircularProgress/></Box> : <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, gap: 2 }}>{metrics.map(([label, value, hint]) => <Paper key={String(label)} sx={{ p: 2.5, border: '1px solid', borderColor: 'divider' }}><Typography color="text.secondary" variant="body2">{label}</Typography><Typography variant="h5" fontWeight={800} mt={1}>{value ?? '—'}</Typography><Typography variant="caption" color="text.secondary">{hint}</Typography></Paper>)}</Box>}{stats && <Paper sx={{ p: 3 }}><Typography variant="h6" fontWeight={750} mb={2}>Today’s production by session</Typography><Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>{['morning','afternoon','evening'].map((session) => <Box key={session} flex={1} p={2} bgcolor="primary.light" borderRadius={2}><Typography textTransform="capitalize">{session}</Typography><Typography variant="h5" fontWeight={750}>{stats.today_by_session?.[session] ?? 0} L</Typography></Box>)}</Stack></Paper>}{stats && <Alert severity="info">Low stock alerts: {stats.low_medicine_stock} medicine items, {stats.low_feed_stock} feed items · Animals under treatment: {stats.animals_under_treatment}</Alert>}</Stack>
}

function ReportsPage() {
  const [days, setDays] = useState(30)
  const query = useQuery({ queryKey: ['reports-overview', days], queryFn: async () => (await api.get('/reports/overview', { params: { days } })).data })
  const report = query.data
  const dailyRows: Array<{ date: string; litres: number }> = report?.daily_milk ?? []
  const peak = Math.max(1, ...dailyRows.map((row) => row.litres))
  return <Stack spacing={3}><Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={2}><Box flex={1}><Typography variant="h4" fontWeight={800}>Reports & Analytics</Typography><Typography color="text.secondary">Real farm records · {report?.period?.from ?? ''} to {report?.period?.to ?? ''}</Typography></Box><TextField select label="Period" value={days} onChange={(event) => setDays(Number(event.target.value))} sx={{ minWidth: 170 }}><MenuItem value={30}>Last 30 days</MenuItem><MenuItem value={90}>Last 90 days</MenuItem><MenuItem value={365}>Last 12 months</MenuItem></TextField><Button variant="outlined" href={`${api.defaults.baseURL}/reports/milk/export?format=xlsx`} target="_blank">Milk Excel</Button><Button variant="outlined" href={`${api.defaults.baseURL}/reports/cattle/export?format=pdf`} target="_blank">Cattle PDF</Button></Stack>{query.isError && <Alert severity="error">Report data could not be loaded.</Alert>}{query.isLoading ? <Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress/></Box> : <><Paper sx={{ p: 2.5 }}><Typography variant="h6" fontWeight={750} mb={2}>Daily milk production (litres)</Typography>{dailyRows.length === 0 ? <Typography color="text.secondary">No milk records in this period.</Typography> : <Box role="img" aria-label="Daily milk production bar chart" sx={{ display: 'flex', alignItems: 'end', gap: 0.75, height: 220, overflowX: 'auto', borderBottom: '1px solid', borderColor: 'divider', pb: 1 }}>{dailyRows.map((row) => <Box key={row.date} title={`${row.date}: ${row.litres} L`} sx={{ minWidth: 12, flex: 1, height: `${Math.max(3, row.litres / peak * 100)}%`, bgcolor: 'primary.main', borderRadius: '4px 4px 0 0' }}/>)}</Box>}{dailyRows.length > 0 && <Stack direction="row" justifyContent="space-between" mt={1}><Typography variant="caption">{dailyRows[0].date}</Typography><Typography variant="caption">{dailyRows[dailyRows.length - 1].date}</Typography></Stack>}</Paper><Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}><Paper sx={{ p: 2.5 }}><Typography variant="h6" fontWeight={750} mb={2}>Cattle distribution</Typography>{(report?.cattle_distribution ?? []).length === 0 ? <Typography color="text.secondary">No cattle records.</Typography> : (report.cattle_distribution as Array<{ type: string; count: number }>).map((row) => <Stack key={row.type} direction="row" justifyContent="space-between" py={0.75}><Typography textTransform="capitalize">{row.type}</Typography><Typography fontWeight={700}>{row.count}</Typography></Stack>)}</Paper><Paper sx={{ p: 2.5 }}><Typography variant="h6" fontWeight={750} mb={2}>Income and expenses by month (₹)</Typography>{(report?.monthly_finance ?? []).length === 0 ? <Typography color="text.secondary">No income, expense, or milk-sale records.</Typography> : (report.monthly_finance as Array<{ month: string; income_inr: number; expenses_inr: number; milk_sales_inr: number; milk_sales_received_inr: number; customer_outstanding_inr: number }>).map((row) => <Box key={row.month} py={1} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}><Typography fontWeight={700}>{row.month}</Typography><Typography variant="body2">Income entries: ₹{row.income_inr.toLocaleString('en-IN')} · Expenses: ₹{row.expenses_inr.toLocaleString('en-IN')}</Typography><Typography variant="body2">Milk sales (not added to income): ₹{row.milk_sales_inr.toLocaleString('en-IN')} · Received: ₹{row.milk_sales_received_inr.toLocaleString('en-IN')} · Outstanding: ₹{row.customer_outstanding_inr.toLocaleString('en-IN')}</Typography></Box>)}</Paper></Box></>}</Stack>
}

function CattleFilesDialog({ animal, role, onClose }: { animal: Record<string, unknown> | null; role: User['role']; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [selectedFiles, setSelectedFiles] = useState<FileList | null>(null)
  const [category, setCategory] = useState('cattle_photo')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const cattleId = String(animal?.id ?? '')
  const query = useQuery({ queryKey: ['cattle-files', cattleId], enabled: !!animal, queryFn: async () => (await api.get(`/files/cattle/${cattleId}`)).data })
  const upload = useMutation({
    mutationFn: async () => {
      if (!selectedFiles?.length) throw new Error('Choose at least one file to upload')
      for (const file of Array.from(selectedFiles)) {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('category', category)
        formData.append('description', description)
        await api.post(`/files/cattle/${cattleId}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })
      }
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['cattle-files', cattleId] }); setSelectedFiles(null); setDescription('') },
    onError: (cause) => setError(cause instanceof Error ? cause.message : 'File upload failed'),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/files/${id}`),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['cattle-files', cattleId] }),
    onError: () => setError('File could not be deleted'),
  })
  const setPrimary = useMutation({
    mutationFn: (id: string) => api.put(`/files/${id}/primary`),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['cattle-files', cattleId] }),
    onError: () => setError('Primary image could not be changed'),
  })
  return <Dialog open={!!animal} onClose={onClose} fullWidth maxWidth="md"><DialogTitle>{String(animal?.name ?? 'Cattle')} · Images & documents</DialogTitle><DialogContent><Stack spacing={2} pt={1}>{error && <Alert severity="error">{error}</Alert>}{role === 'admin' && <Paper variant="outlined" sx={{ p: 2 }}><Stack spacing={2}><Button component="label" variant="outlined" startIcon={<AttachFileOutlined/>}>Choose files<input hidden type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" onChange={(event) => setSelectedFiles(event.target.files)}/></Button><Typography variant="caption" color="text.secondary">{selectedFiles ? Array.from(selectedFiles).map((file) => file.name).join(', ') : 'JPEG, PNG, WebP or PDF · maximum 10 MB per file'}</Typography><TextField select label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>{['cattle_photo','purchase_document','insurance','vaccination_certificate','veterinary_prescription','laboratory_report','treatment_document','other'].map((value) => <MenuItem key={value} value={value}>{value.replaceAll('_',' ')}</MenuItem>)}</TextField><TextField label="Description" value={description} onChange={(event) => setDescription(event.target.value)}/><Button variant="contained" disabled={upload.isPending || !selectedFiles?.length} onClick={() => { setError(''); upload.mutate() }}>{upload.isPending ? 'Uploading...' : 'Upload selected'}</Button></Stack></Paper>}{query.isLoading ? <CircularProgress/> : query.isError ? <Alert severity="error">Files could not be loaded.</Alert> : (query.data ?? []).length === 0 ? <Typography color="text.secondary">No files attached to this animal.</Typography> : <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 2 }}>{(query.data ?? []).map((file: Record<string, string | boolean>) => <Paper key={String(file.id)} variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1}>{String(file.content_type).startsWith('image/') && <Box component="img" src={`${api.defaults.baseURL}/files/${file.id}`} alt={String(file.file_name)} sx={{ width: '100%', height: 180, objectFit: 'cover', borderRadius: 1 }}/>}<Typography fontWeight={700} noWrap>{String(file.file_name)}</Typography><Typography variant="caption" color="text.secondary">{String(file.category).replaceAll('_',' ')} · {(Number(file.file_size) / 1024).toFixed(0)} KB {file.is_primary ? '· Primary' : ''}</Typography><Stack direction="row" spacing={1} flexWrap="wrap"><Button size="small" href={`${api.defaults.baseURL}/files/${file.id}`} target="_blank" rel="noreferrer">Preview / download</Button>{role === 'admin' && String(file.content_type).startsWith('image/') && !file.is_primary && <Button size="small" disabled={setPrimary.isPending} onClick={() => setPrimary.mutate(String(file.id))}>Set primary</Button>}{role === 'admin' && <Button size="small" color="error" onClick={() => { if (window.confirm(`Delete ${file.file_name}?`)) remove.mutate(String(file.id)) }}>Delete</Button>}</Stack></Stack></Paper>)}</Box>}</Stack></DialogContent><DialogActions><Button onClick={onClose}>Close</Button></DialogActions></Dialog>
}

function CattleHistoryDialog({ animal, onClose }: { animal: Record<string, unknown> | null; onClose: () => void }) {
  const cattleId = String(animal?.id ?? '')
  const query = useQuery({
    queryKey: ['cattle-history', cattleId],
    enabled: !!animal,
    queryFn: async () => (await api.get(`/resources/cattle/${cattleId}/history`)).data as {
      animal: Record<string, unknown>
      history: Record<string, Array<Record<string, unknown>>>
    },
  })
  const relationshipQuery = useQuery({
    queryKey: ['cattle-history-references'],
    enabled: !!animal,
    queryFn: async () => {
      const [cattle, feed] = await Promise.all([
        loadResourceReferences('cattle'),
        loadResourceReferences('feed'),
      ])
      return { cattle, feed }
    },
  })
  const [tab, setTab] = useState(0)
  const formatHistoryValue = (field: string, value: unknown) => {
    const collection = field === 'feed_item_id'
      ? relationshipQuery.data?.feed
      : ['cattle_id', 'mother_cattle_id', 'father_cattle_id', 'calf_cattle_id'].includes(field)
        ? relationshipQuery.data?.cattle
        : undefined
    const related = collection?.find((record) => record.id === String(value))
    return related?.name || formatCell(value)
  }
  const sections: Record<string, string> = {
    milk: 'Milk production',
    breeding: 'Breeding',
    calving: 'Calving',
    health: 'Health & veterinary',
    feed: 'Feed',
    purchases: 'Purchase history',
    sales: 'Sale history',
  }
  return <Dialog open={!!animal} onClose={onClose} fullWidth maxWidth="md">
    <DialogTitle>{String(animal?.name ?? 'Cattle')} · Profile & history</DialogTitle>
    <DialogContent>
      {query.isLoading ? <CircularProgress/> : query.isError ? <Alert severity="error">Animal history could not be loaded.</Alert> : <Stack spacing={2} pt={1}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto"><Tab label="Overview"/><Tab label="Images"/><Tab label="Documents"/><Tab label="Milk"/><Tab label="Breeding"/><Tab label="Calving"/><Tab label="Health"/><Tab label="Feed"/><Tab label="Expenses"/><Tab label="Custom fields"/></Tabs>
        {tab === 0 && <Paper variant="outlined" sx={{ p: 2 }}><Typography variant="h6">Overview</Typography><Typography>
          {String(query.data?.animal.cattle_id ?? '')} · {String(query.data?.animal.type ?? '')} · {String(query.data?.animal.breed ?? 'Breed not recorded')} · {String(query.data?.animal.status ?? '')}
        </Typography><Typography color="text.secondary">
          Ear tag: {String(query.data?.animal.ear_tag_number ?? '—')} · DOB: {formatCell(query.data?.animal.date_of_birth)} · Weight: {formatCell(query.data?.animal.weight_kg)} kg
        </Typography></Paper>}
        {(tab === 1 || tab === 2) && <Paper variant="outlined" sx={{ p: 2 }}><Typography variant="h6">{tab === 1 ? 'Images' : 'Documents'}</Typography><Typography color="text.secondary">Use the cattle file gallery action on the Cattle table to upload, preview, classify and set primary images or documents.</Typography></Paper>}
        {Object.entries(sections).map(([key, title]) => {
          const targetTab = key === 'milk' ? 3 : key === 'breeding' ? 4 : key === 'calving' ? 5 : key === 'health' ? 6 : key === 'feed' ? 7 : key === 'purchases' ? 8 : key === 'sales' ? 8 : -1
          if (targetTab !== tab) return null
          const records = query.data?.history[key] ?? []
          return <Paper key={key} variant="outlined" sx={{ p: 2 }}>
            <Typography variant="h6" mb={1}>{title} ({records.length})</Typography>
            {records.length === 0 ? <Typography color="text.secondary">No records.</Typography> : <Stack spacing={1}>
              {records.map((record) => <Box key={String(record.id)} sx={{ borderBottom: '1px solid', borderColor: 'divider', pb: 1 }}>
                {Object.entries(record).filter(([field, value]) => field !== 'id' && field !== 'created_by' && value != null && typeof value !== 'object').slice(0, 7).map(([field, value]) =>
                  <Typography key={field} variant="body2"><b>{field.replaceAll('_', ' ')}:</b> {formatHistoryValue(field, value)}</Typography>,
                )}
              </Box>)}
            </Stack>}
          </Paper>
        })}
        {tab === 8 && <Paper variant="outlined" sx={{ p: 2 }}><Typography variant="h6">Expenses</Typography><Typography color="text.secondary">Use the Income & Expenses module and cattle purchase/sale profit endpoints for linked cost reporting.</Typography></Paper>}
        {tab === 9 && <Paper variant="outlined" sx={{ p: 2 }}><Typography variant="h6">Custom fields</Typography>{Object.entries(query.data?.animal.custom_fields ?? {}).length === 0 ? <Typography color="text.secondary">No custom field values recorded.</Typography> : Object.entries(query.data?.animal.custom_fields ?? {}).map(([key, value]) => <Typography key={key}><b>{key.replaceAll('_',' ')}:</b> {formatCell(value)}</Typography>)}</Paper>}
      </Stack>}
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
  </Dialog>
}

function ConvertCalfButton({ record }: { record: Record<string, unknown> }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [cattleId, setCattleId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const convert = useMutation({
    mutationFn: () => api.post(`/resources/calving/${record.id}/convert-calf`, { cattle_id: cattleId.trim() }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['resource', 'cattle'] })
      await queryClient.invalidateQueries({ queryKey: ['resource', 'calving'] })
      setOpen(false)
      setError('')
      setNotice('Calf profile created and linked to its birth record.')
    },
    onError: () => setError('Calf profile could not be created. Check the cattle ID and try again.'),
  })
  return <>
    <Button size="small" onClick={() => { setCattleId(''); setError(''); setOpen(true) }}>Create calf profile</Button>
    <Dialog open={open} onClose={() => setOpen(false)}>
      <DialogTitle>Create cattle profile from calf record</DialogTitle>
      <DialogContent><Stack spacing={2} pt={1}>
        {error && <Alert severity="error">{error}</Alert>}
        <Typography color="text.secondary">The calf's name, gender, breed, birth date, weight, and parent links will be copied from this calving record.</Typography>
        <TextField autoFocus label="Unique cattle ID" value={cattleId} onChange={(event) => setCattleId(event.target.value)} required/>
      </Stack></DialogContent>
      <DialogActions><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="contained" disabled={convert.isPending || !cattleId.trim()} onClick={() => convert.mutate()}>{convert.isPending ? 'Creating...' : 'Create profile'}</Button></DialogActions>
    </Dialog>
    <Snackbar open={!!notice} autoHideDuration={3500} onClose={() => setNotice('')} message={notice}/>
  </>
}

function BulkMilkPage({ role }: { role: User['role'] }) {
  const queryClient = useQueryClient()
  const mobile = useMediaQuery('(max-width:900px)')
  const localToday = () => {
    const now = new Date()
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  }
  const [recordDate, setRecordDate] = useState(localToday)
  const [session, setSession] = useState('morning')
  const [rows, setRows] = useState([{ cattle_id: '', quantity_litres: '', fat_percentage: '', snf_percentage: '' }])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const cattleQuery = useQuery({
    queryKey: ['references', 'cattle', 'bulk-milk'],
    queryFn: () => loadResourceReferences('cattle'),
  })
  const save = useMutation({
    mutationFn: () => api.post('/resources/milk/bulk', {
      date: recordDate,
      session,
      records: rows.map((row) => ({
        cattle_id: row.cattle_id,
        quantity_litres: Number(row.quantity_litres),
        ...(row.fat_percentage ? { fat_percentage: Number(row.fat_percentage) } : {}),
        ...(row.snf_percentage ? { snf_percentage: Number(row.snf_percentage) } : {}),
      })),
    }),
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({ queryKey: ['resource', 'milk'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      await queryClient.invalidateQueries({ queryKey: ['reports-overview'] })
      setRows([{ cattle_id: '', quantity_litres: '', fat_percentage: '', snf_percentage: '' }])
      setNotice(`${data.count} milk records saved.`)
      setError('')
    },
    onError: () => setError('Bulk entry was not saved. Check that each animal is unique and no session record already exists.'),
  })
  const updateRow = (index: number, field: keyof typeof rows[number], value: string) => {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row))
  }
  return <Stack spacing={2.5}>
    <Box><Typography variant="h4" fontWeight={800}>Quick milk entry</Typography><Typography color="text.secondary">Record the same date and milking session for multiple animals.</Typography></Box>
    {role !== 'admin' && <Alert severity="info">Viewer accounts can review milk records but cannot add production.</Alert>}
    {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
    {cattleQuery.isError && <Alert severity="error">Cattle could not be loaded.</Alert>}
    {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
      <TextField label="Date" type="date" value={recordDate} onChange={(event) => setRecordDate(event.target.value)} InputLabelProps={{ shrink: true }} required/>
      <TextField select label="Session" value={session} onChange={(event) => setSession(event.target.value)}>
        {['morning','afternoon','evening'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
      </TextField>
    </Stack>
    {mobile ? <Stack spacing={1.5}>
      {rows.map((row, index) => <Paper key={index} variant="outlined" sx={{ p: 1.5 }}>
        <Stack spacing={1.5}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography fontWeight={700}>Animal {index + 1}</Typography>
            <Button color="error" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</Button>
          </Stack>
          <TextField select fullWidth label="Cattle" value={row.cattle_id} onChange={(event) => updateRow(index, 'cattle_id', event.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
            <MenuItem value="" disabled>Select cattle</MenuItem>
            {(cattleQuery.data ?? []).map((animal) => <MenuItem key={animal.id} value={animal.id}>{animal.name} · {animal.cattle_id}</MenuItem>)}
          </TextField>
          <TextField fullWidth type="number" label="Milk (L)" placeholder="e.g. 15" value={row.quantity_litres} onChange={(event) => updateRow(index, 'quantity_litres', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0.01, step: 'any' }} required/>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
            <TextField fullWidth type="number" label="Fat %" placeholder="e.g. 4.0" value={row.fat_percentage} onChange={(event) => updateRow(index, 'fat_percentage', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0, max: 100, step: 'any' }}/>
            <TextField fullWidth type="number" label="SNF %" placeholder="e.g. 8.5" value={row.snf_percentage} onChange={(event) => updateRow(index, 'snf_percentage', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0, max: 100, step: 'any' }}/>
          </Box>
        </Stack>
      </Paper>)}
    </Stack> : <Paper sx={{ overflowX: 'auto', maxWidth: '100%' }}><Table size="small" sx={{ minWidth: 780 }}><TableHead><TableRow>{['Animal','Milk (L)','Fat %','SNF %','Actions'].map((label) => <TableCell key={label}><b>{label}</b></TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.map((row, index) => <TableRow key={index}>
        <TableCell sx={{ minWidth: 240 }}><TextField select fullWidth label="Cattle" value={row.cattle_id} onChange={(event) => updateRow(index, 'cattle_id', event.target.value)} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
          <MenuItem value="" disabled>Select cattle</MenuItem>
          {(cattleQuery.data ?? []).map((animal) => <MenuItem key={animal.id} value={animal.id}>{animal.name} · {animal.cattle_id}</MenuItem>)}
        </TextField></TableCell>
        <TableCell sx={{ minWidth: 140 }}><TextField fullWidth type="number" label="Milk (L)" placeholder="e.g. 15" value={row.quantity_litres} onChange={(event) => updateRow(index, 'quantity_litres', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0.01, step: 'any' }} required/></TableCell>
        <TableCell sx={{ minWidth: 140 }}><TextField fullWidth type="number" label="Fat %" placeholder="e.g. 4.0" value={row.fat_percentage} onChange={(event) => updateRow(index, 'fat_percentage', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0, max: 100, step: 'any' }}/></TableCell>
        <TableCell sx={{ minWidth: 140 }}><TextField fullWidth type="number" label="SNF %" placeholder="e.g. 8.5" value={row.snf_percentage} onChange={(event) => updateRow(index, 'snf_percentage', event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: 0, max: 100, step: 'any' }}/></TableCell>
        <TableCell><Button color="error" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</Button></TableCell>
      </TableRow>)}</TableBody>
    </Table></Paper>}
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button variant="outlined" disabled={rows.length >= 100} onClick={() => setRows((current) => [...current, { cattle_id: '', quantity_litres: '', fat_percentage: '', snf_percentage: '' }])}>Add animal</Button>
      <Button variant="contained" disabled={role !== 'admin' || save.isPending || rows.some((row) => !row.cattle_id || !Number(row.quantity_litres))} onClick={() => { setError(''); save.mutate() }}>{save.isPending ? 'Saving...' : 'Save all records'}</Button>
    </Stack>
  </Stack>
}

function ResourcePage({ module, role }: { module: Module; role: User['role'] }) {
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState(false)
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [fileAnimal, setFileAnimal] = useState<Record<string, unknown> | null>(null)
  const [historyAnimal, setHistoryAnimal] = useState<Record<string, unknown> | null>(null)
  const [stockRecord, setStockRecord] = useState<Record<string, unknown> | null>(null)
  const [stockDelta, setStockDelta] = useState('')
  const [stockReason, setStockReason] = useState('')
  const [search, setSearch] = useState('')
  const [cattleType, setCattleType] = useState('')
  const [breedFilter, setBreedFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['resource', module.key, search, cattleType, breedFilter, statusFilter, page], queryFn: async () => (await api.get(`/resources/${module.key}`, { params: { q: search || undefined, type: module.key === 'cattle' ? cattleType || undefined : undefined, breed: module.key === 'cattle' ? breedFilter || undefined : undefined, status: module.key === 'cattle' ? statusFilter || undefined : undefined, page, page_size: 25 } })).data })
  const customFields = useQuery({ queryKey: ['custom-fields', module.key], queryFn: async () => (await api.get(`/resources/${module.key}/fields`)).data })
  const referenceKeys = [...new Set(module.fields.map((field) => field.relation).filter((value): value is string => !!value))]
  const cattleReferences = useQuery({ queryKey: ['references', 'cattle'], enabled: referenceKeys.includes('cattle'), queryFn: () => loadResourceReferences('cattle') })
  const feedReferences = useQuery({ queryKey: ['references', 'feed'], enabled: referenceKeys.includes('feed'), queryFn: () => loadResourceReferences('feed') })
  const customerReferences = useQuery({ queryKey: ['references', 'customers'], enabled: referenceKeys.includes('customers'), queryFn: () => loadResourceReferences('customers') })
  const staffReferences = useQuery({ queryKey: ['references', 'staff'], enabled: referenceKeys.includes('staff'), queryFn: () => loadResourceReferences('staff') })
  const referenceData: Record<string, Array<Record<string, string>>> = {
    cattle: cattleReferences.data ?? [],
    feed: feedReferences.data ?? [],
    customers: customerReferences.data ?? [],
    staff: staffReferences.data ?? [],
  }
  const allFields: Field[] = [
    ...module.fields.map((field) => field.relation ? {
      ...field,
      type: 'select',
      options: referenceData[field.relation].map((record) => record.id),
    } : field),
    ...(customFields.data ?? []).map((field: Record<string, unknown>) => ({
      key: `custom:${String(field.key)}`,
      customKey: String(field.key),
      label: String(field.label),
      type: String(field.field_type),
      required: Boolean(field.required),
      options: Array.isArray(field.options) ? field.options as string[] : [],
      editable: field.editable !== false,
      minimum: typeof field.minimum === 'number' ? field.minimum : undefined,
      maximum: typeof field.maximum === 'number' ? field.maximum : undefined,
      maximum_length: typeof field.maximum_length === 'number' ? field.maximum_length : undefined,
      defaultValue: field.default_value,
    })),
  ]
  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {}
      const customValues: Record<string, unknown> = {}
      for (const field of allFields) {
        if (editing && ['medicines','feed','inventory'].includes(module.key) && field.key === 'quantity') continue
        if (editing && module.key === 'feed-records' && ['quantity','feed_item_id'].includes(field.key)) continue
        const value = values[field.key]
        if (value !== undefined && value !== '') {
          if (field.customKey) {
            if (field.type === 'integer' || field.type === 'decimal' || field.type === 'currency' || field.type === 'percentage') customValues[field.customKey] = Number(value)
            else if (field.type === 'checkbox') customValues[field.customKey] = value === 'true'
            else if (field.type === 'multi_select') customValues[field.customKey] = value.split(',').map((option) => option.trim()).filter(Boolean)
            else customValues[field.customKey] = value
          } else if (field.type === 'number') payload[field.key] = Number(value)
          else if (field.key === 'options') payload[field.key] = value.split(',').map((option) => option.trim()).filter(Boolean)
          else if (field.key === 'required') payload[field.key] = value === 'true'
          else payload[field.key] = value
        } else if (field.required && !editing) throw new Error(`${field.label} is required`)
      }
      if (Object.keys(customValues).length > 0) payload.custom_fields = customValues
      if (editing) await api.patch(`/resources/${module.key}/${editing.id}`, payload)
      else await api.post(`/resources/${module.key}`, payload)
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['resource', module.key] }); await queryClient.invalidateQueries({ queryKey: ['dashboard'] }); setDialog(false); setNotice(editing ? 'Record updated' : 'Record added') },
    onError: (cause) => setError(cause instanceof Error ? cause.message : 'Could not save this record'),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/resources/${module.key}/${id}`),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['resource', module.key] }); setNotice('Record deleted') },
    onError: () => setError('Could not delete this record'),
  })
  const adjustStock = useMutation({
    mutationFn: () => api.post(`/resources/${module.key}/${stockRecord?.id}/stock`, { quantity_delta: Number(stockDelta), reason: stockReason }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['resource', module.key] }); setStockRecord(null); setStockDelta(''); setStockReason(''); setNotice('Stock adjusted') },
    onError: () => setError('Stock adjustment failed. Check the quantity and current stock.'),
  })
  const rows = query.data?.items ?? []
  const openNew = () => {
    setEditing(null)
    setValues(Object.fromEntries(allFields.filter((field) => field.customKey && field.defaultValue != null).map((field) => [
      field.key,
      Array.isArray(field.defaultValue) ? field.defaultValue.join(', ') : String(field.defaultValue),
    ])))
    setError('')
    setDialog(true)
  }
  const openEdit = (record: Record<string, unknown>) => {
    setEditing(record); setError('')
    const formValues: Record<string, string> = {}
    allFields.forEach((field) => {
      const value = field.customKey ? (record.custom_fields as Record<string, unknown> | undefined)?.[field.customKey] : record[field.key]
      formValues[field.key] = value == null ? '' : Array.isArray(value) ? value.join(', ') : String(value).slice(0, 10)
    })
    setValues(formValues); setDialog(true)
  }
  return <Stack spacing={2.5}><Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}><Box flex={1}><Typography variant="h4" fontWeight={800}>{module.label}</Typography><Typography color="text.secondary">{query.data?.total ?? 0} records in this farm</Typography></Box><TextField label="Search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} sx={{ width: { xs: '100%', sm: 260 } }}/>{module.key === 'cattle' && <><TextField select label="Animal type" value={cattleType} onChange={(event) => { setCattleType(event.target.value); setPage(1) }} sx={{ minWidth: 150 }}><MenuItem value="">All types</MenuItem>{['cow','buffalo','goat','sheep','other'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField><TextField label="Breed" value={breedFilter} onChange={(event) => { setBreedFilter(event.target.value); setPage(1) }} sx={{ minWidth: 150 }}/><TextField select label="Status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }} sx={{ minWidth: 150 }}><MenuItem value="">All statuses</MenuItem>{['active','pregnant','lactating','dry','under_treatment','sold','deceased'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></>}{role === 'admin' && <Button variant="contained" startIcon={<Add/>} onClick={openNew}>Add record</Button>}</Stack>{error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}{query.isError && <Alert severity="error">Records could not be loaded from the server.</Alert>}{query.isLoading ? <Box sx={{ py: 8, textAlign: 'center' }}><CircularProgress/></Box> : rows.length === 0 ? <Paper sx={{ p: 6, textAlign: 'center' }}><Typography variant="h6">No {module.label.toLowerCase()} records yet</Typography><Typography color="text.secondary" mb={2}>Records you add will appear here.</Typography>{role === 'admin' && <Button variant="outlined" onClick={openNew}>Add first record</Button>}</Paper> : <Paper sx={{ overflowX: 'auto', maxWidth: '100%' }}><Table size="small"><TableHead><TableRow>{module.fields.slice(0, 5).map((field) => <TableCell key={field.key}><b>{field.label}</b></TableCell>)}<TableCell><b>Actions</b></TableCell></TableRow></TableHead><TableBody>{rows.map((row: Record<string, unknown>) => <TableRow key={String(row.id)} hover>{module.fields.slice(0, 5).map((field) => { const raw = row[field.key]; const relation = field.relation ? referenceData[field.relation]?.find((record) => record.id === String(raw)) : undefined; const cattleRef = ['cattle_id', 'mother_cattle_id', 'father_cattle_id'].includes(field.key) ? relation : undefined; return <TableCell key={field.key}>{cattleRef ? `${cattleRef.name} · ${cattleRef.cattle_id}` : relation?.name || formatCell(raw)}</TableCell> })}<TableCell>{module.key === 'cattle' && <><IconButton aria-label="Animal history" onClick={() => setHistoryAnimal(row)}><InfoOutlined fontSize="small"/></IconButton><IconButton aria-label="Animal files" onClick={() => setFileAnimal(row)}><AttachFileOutlined fontSize="small"/></IconButton></>}{module.key === 'calving' && role === 'admin' && !row.calf_cattle_id && <ConvertCalfButton record={row}/ >}{module.key === 'sales' && <Button size="small" onClick={() => window.open(`${api.defaults.baseURL}/reports/sales/${String(row.id)}/receipt`, '_blank', 'noopener,noreferrer')}>Receipt</Button>}{role === 'admin' && ['medicines','feed','inventory'].includes(module.key) && <Button size="small" onClick={() => { setStockRecord(row); setStockDelta(''); setStockReason('') }}>Adjust stock</Button>}{role === 'admin' && <><IconButton aria-label="Edit" onClick={() => openEdit(row)}><EditOutlined fontSize="small"/></IconButton><IconButton aria-label="Delete" onClick={() => { if (window.confirm(`Delete this ${module.label.toLowerCase()} record?`)) remove.mutate(String(row.id)) }}><DeleteOutline fontSize="small"/></IconButton></>}</TableCell></TableRow>)}</TableBody></Table><Box display="flex" justifyContent="flex-end" p={1.5}><Pagination page={page} count={Math.max(1, Math.ceil((query.data?.total ?? 0) / 25))} onChange={(_, selectedPage) => setPage(selectedPage)} color="primary"/></Box></Paper>}<Dialog open={dialog} onClose={() => setDialog(false)} fullWidth maxWidth="sm"><DialogTitle>{editing ? `Edit ${module.label}` : `Add ${module.label}`}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>{allFields.map((field) => { const type = field.type === 'number' || ['integer','decimal','currency','percentage'].includes(field.type ?? '') ? 'number' : ['date','date_time'].includes(field.type ?? '') ? field.type === 'date_time' ? 'datetime-local' : 'date' : field.type === 'email' ? 'email' : 'text'; const select = field.type === 'select' || ['dropdown','radio','checkbox'].includes(field.type ?? ''); const choices = field.relation ? referenceData[field.relation].map((record) => ({ id: record.id, label: record.name || record.cattle_id || record.id })) : (field.options ?? (field.type === 'checkbox' ? ['true','false'] : [])).map((option) => ({ id: option, label: option.replaceAll('_', ' ') })); const isStockQuantity = Boolean(editing && ['medicines','feed','inventory'].includes(module.key) && field.key === 'quantity'); const isConsumedFeedQuantity = Boolean(editing && module.key === 'feed-records' && ['quantity','feed_item_id'].includes(field.key)); return <TextField key={field.key} label={field.label} required={Boolean(field.required)} type={type} multiline={field.type === 'long' || field.type === 'long_text'} minRows={field.type === 'long' || field.type === 'long_text' ? 3 : undefined} select={select} disabled={field.customKey ? field.editable === false || role !== 'admin' : role !== 'admin' || isStockQuantity || isConsumedFeedQuantity} helperText={isStockQuantity ? 'Use Adjust stock to record a stock movement.' : isConsumedFeedQuantity ? 'Delete and re-enter this feed record to correct stock.' : undefined} InputLabelProps={type === 'date' || type === 'datetime-local' ? { shrink: true } : undefined} value={values[field.key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} inputProps={{ ...(type === 'number' ? { min: field.minimum ?? 0, max: field.maximum, step: field.type === 'integer' ? 1 : 'any' } : {}), ...(field.maximum_length ? { maxLength: field.maximum_length } : {}) }}>{select && choices.map((choice) => <MenuItem key={choice.id} value={choice.id}>{choice.label}</MenuItem>)}</TextField>})}</Stack></DialogContent><DialogActions><Button onClick={() => setDialog(false)}>Cancel</Button><Button variant="contained" disabled={save.isPending || role !== 'admin'} onClick={() => { setError(''); save.mutate() }}>{save.isPending ? 'Saving...' : 'Save'}</Button></DialogActions></Dialog><Dialog open={!!stockRecord} onClose={() => setStockRecord(null)}><DialogTitle>Adjust {String(stockRecord?.name ?? 'stock')}</DialogTitle><DialogContent><Stack spacing={2} pt={1}><Typography color="text.secondary">Current quantity: {formatCell(stockRecord?.quantity)}. Use a negative quantity to record stock usage.</Typography><TextField label="Quantity change" type="number" value={stockDelta} onChange={(event) => setStockDelta(event.target.value)} inputProps={{ step: 'any' }} required/><TextField label="Reason" value={stockReason} onChange={(event) => setStockReason(event.target.value)} required/></Stack></DialogContent><DialogActions><Button onClick={() => setStockRecord(null)}>Cancel</Button><Button variant="contained" disabled={adjustStock.isPending || !Number(stockDelta) || !stockReason.trim()} onClick={() => adjustStock.mutate()}>Apply adjustment</Button></DialogActions></Dialog><CattleFilesDialog animal={fileAnimal} role={role} onClose={() => setFileAnimal(null)}/><CattleHistoryDialog animal={historyAnimal} onClose={() => setHistoryAnimal(null)}/><Snackbar open={!!notice} autoHideDuration={3500} onClose={() => setNotice('')} message={notice}/></Stack>
}

function UsersPage({ role }: { role: User['role'] }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false); const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [mobile, setMobile] = useState(''); const [password, setPassword] = useState(''); const [userRole, setUserRole] = useState('viewer'); const [error, setError] = useState('')
  const query = useQuery({ queryKey: ['users'], queryFn: async () => (await api.get('/users/')).data })
  const lifecycle = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => api.patch(`/users/${id}/lifecycle`, { is_active }),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
  const create = useMutation({
    mutationFn: () => api.post('/users/', { name, email, mobile_number: mobile, password, role: userRole }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['users'] }); setOpen(false); setName(''); setEmail(''); setMobile(''); setPassword(''); setError('') },
    onError: (cause: unknown) => {
      const response = (cause as { response?: { data?: { detail?: unknown } } }).response
      const detail = response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Unable to create user. Check the entered details and try again.')
    },
  })
  return <Stack spacing={2}><Typography variant="h4" fontWeight={800}>User Management</Typography>{role === 'admin' && <Button sx={{ alignSelf: 'flex-start' }} variant="contained" onClick={() => { setError(''); setOpen(true) }}>Add user</Button>}{query.isError && <Alert severity="error">Users could not be loaded. Check your session and try again.</Alert>}{query.isLoading ? <CircularProgress/> : <Paper sx={{ overflowX: 'auto', maxWidth: '100%' }}><Table><TableHead><TableRow>{['Name','Email','Role','Status'].map((heading) => <TableCell key={heading}><b>{heading}</b></TableCell>)}</TableRow></TableHead><TableBody>{(query.data ?? []).map((row: Record<string, string>) => <TableRow key={row.id}><TableCell>{row.name}</TableCell><TableCell>{row.email}</TableCell><TableCell>{row.role}</TableCell><TableCell>{String(row.is_active) === 'true' ? 'Active' : 'Inactive'}{role === 'admin' && <Button size="small" sx={{ ml: 1 }} disabled={lifecycle.isPending} onClick={() => lifecycle.mutate({ id: row.id, is_active: String(row.is_active) !== 'true' })}>{String(row.is_active) === 'true' ? 'Deactivate' : 'Activate'}</Button>}</TableCell></TableRow>)}</TableBody></Table></Paper>}<Dialog open={open} onClose={() => setOpen(false)}><DialogTitle>Add farm user</DialogTitle><DialogContent><Stack spacing={2} pt={1}>{error && <Alert severity="error">{error}</Alert>}<TextField label="Name" value={name} onChange={(event) => setName(event.target.value)} required/><TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required/><TextField label="Mobile" value={mobile} onChange={(event) => setMobile(event.target.value)} helperText="Enter 10–15 digits." required/><TextField label="Initial password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} error={password.length > 0 && password.length < 12} helperText="Use at least 12 characters." required/><TextField select label="Role" value={userRole} onChange={(event) => setUserRole(event.target.value)}><MenuItem value="viewer">Viewer</MenuItem><MenuItem value="admin">Admin</MenuItem></TextField></Stack></DialogContent><DialogActions><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="contained" disabled={create.isPending || !name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || mobile.replace(/\D/g, '').length < 10 || mobile.replace(/\D/g, '').length > 15 || password.length < 12} onClick={() => create.mutate()}>{create.isPending ? 'Creating…' : 'Create'}</Button></DialogActions></Dialog></Stack>
}

function NotificationsPage({ role }: { role: User['role'] }) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api.get('/notifications/inbox')).data })
  const preferences = useQuery({ queryKey: ['notification-preferences'], queryFn: async () => (await api.get('/notifications/preferences')).data as NotificationPreferences })
  const [daysBeforeDraft, setDaysBeforeDraft] = useState<Partial<Record<DateReminderCategory, string>>>({})
  const savePreferences = useMutation({
    mutationFn: (values: NotificationPreferences) => api.put('/notifications/preferences', values),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notification-preferences'] }),
  })
  const markRead = useMutation({ mutationFn: (id: string) => api.patch(`/notifications/${id}/read`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }) })
  const generate = useMutation({ mutationFn: () => api.post('/notifications/generate'), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }) })
  const preferenceData = preferences.data ?? defaultNotificationPreferences
  const preferencesDisabled = preferences.isLoading || preferences.isError || savePreferences.isPending
  const togglePreference = (category: NotificationCategory, enabled: boolean) => savePreferences.mutate({
    ...preferenceData,
    [category]: enabled,
    days_before: preferenceData.days_before,
  })
  const saveDaysBefore = (category: DateReminderCategory, rawValue: string) => {
    const days = Number(rawValue)
    if (rawValue === '' || !Number.isInteger(days) || days < 0 || days > 365) {
      setDaysBeforeDraft((current) => ({ ...current, [category]: String(preferenceData.days_before[category]) }))
      return
    }
    const updatedDays = { ...preferenceData.days_before, [category]: days }
    savePreferences.mutate({ ...preferenceData, days_before: updatedDays })
  }
  return <Stack spacing={2}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
      <Box flex={1}>
        <Typography variant="h4" fontWeight={800}>Reminders</Typography>
        <Typography color="text.secondary">Due dates, follow-ups and stock alerts for your farm</Typography>
      </Box>
      {role === 'admin' && <Button variant="contained" disabled={generate.isPending} onClick={() => generate.mutate()}>{generate.isPending ? 'Checking...' : 'Refresh reminders'}</Button>}
    </Stack>
    {role === 'admin' && <Paper sx={{ p: 2 }}>
      <Typography fontWeight={750} mb={1}>Notification preferences</Typography>
      <Typography color="text.secondary" variant="body2" mb={2}>Date reminders use a separate lead time for each category. Low-stock reminders use each item's Minimum stock value and trigger when its quantity is at or below that value.</Typography>
      {preferences.isError && <Alert severity="error" sx={{ mb: 2 }}>Notification preferences could not be loaded.</Alert>}
      {savePreferences.isError && <Alert severity="error" sx={{ mb: 2 }}>Notification preferences could not be saved.</Alert>}
      <Stack spacing={1.5}>
        {notificationCategories.map((category) => {
          const dateBased = dateReminderCategories.has(category.key as DateReminderCategory)
          const dateCategory = category.key as DateReminderCategory
          return <Stack key={category.key} direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={1}>
            <FormControlLabel
              sx={{ flex: 1, m: 0 }}
              control={<Checkbox checked={preferenceData[category.key]} onChange={(_, checked) => togglePreference(category.key, checked)} disabled={preferencesDisabled}/>}
              label={category.label}
            />
            {dateBased
              ? <TextField
                  type="number"
                  size="small"
                  label="Remind before (days)"
                  value={daysBeforeDraft[dateCategory] ?? preferenceData.days_before[dateCategory]}
                  onChange={(event) => setDaysBeforeDraft((current) => ({ ...current, [dateCategory]: event.target.value }))}
                  onBlur={(event) => saveDaysBefore(dateCategory, event.target.value)}
                  disabled={preferencesDisabled || !preferenceData[category.key]}
                  inputProps={{ min: 0, max: 365, step: 1 }}
                  helperText="0 = on the due date"
                  sx={{ minWidth: 210 }}
                />
              : <Typography variant="body2" color="text.secondary" sx={{ minWidth: { sm: 210 } }}>
                  Set this item's Minimum stock in Feed Stock or Medicines.
                </Typography>}
          </Stack>
        })}
      </Stack>
    </Paper>}
    {query.isError && <Alert severity="error">Reminders could not be loaded.</Alert>}
    {query.isLoading ? <CircularProgress/> : (query.data ?? []).length === 0
      ? <Paper sx={{ p: 5, textAlign: 'center' }}><Typography variant="h6">You’re all caught up</Typography><Typography color="text.secondary">No reminders have been generated.</Typography></Paper>
      : (query.data ?? []).map((item: Record<string, string | null>) => <Paper key={String(item.id)} sx={{ p: 2, border: '1px solid', borderColor: item.read_at ? 'divider' : 'primary.light' }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
            <Box flex={1}>
              <Typography fontWeight={750}>{item.title}</Typography>
              <Typography color="text.secondary">{item.message}</Typography>
              <Typography variant="caption">{String(item.category).replaceAll('_', ' ')} · Due {item.due_date}</Typography>
            </Box>
            {!item.read_at && <Button size="small" disabled={markRead.isPending} onClick={() => markRead.mutate(String(item.id))}>Mark read</Button>}
          </Stack>
        </Paper>)}
  </Stack>
}

function SettingsPage({ role }: { role: User['role'] }) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['farm-settings'], queryFn: async () => (await api.get('/farms/me')).data })
  type FarmSettings = { name: string; manager_name: string; mobile_number: string; language: string; timezone: string; currency: string; viewer_exports_enabled: boolean }
  const [changes, setChanges] = useState<Partial<FarmSettings>>({})
  const values: FarmSettings = { name: '', manager_name: '', mobile_number: '', language: 'en', timezone: 'Asia/Kolkata', currency: 'INR', viewer_exports_enabled: false, ...query.data, ...changes }
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const update = <K extends keyof FarmSettings,>(key: K, value: FarmSettings[K]) => setChanges((previous) => ({ ...previous, [key]: value }))
  const save = useMutation({
    mutationFn: () => api.patch('/farms/me', values),
    onSuccess: async () => { setChanges({}); await queryClient.invalidateQueries({ queryKey: ['farm-settings'] }); setNotice('Farm settings saved') },
    onError: () => setError('Farm settings could not be saved'),
  })
  return <Stack spacing={2}><Typography variant="h4" fontWeight={800}>Farm Settings</Typography>{error && <Alert severity="error">{error}</Alert>}{query.isLoading ? <CircularProgress/> : query.isError ? <Alert severity="error">Farm settings could not be loaded.</Alert> : <Paper sx={{ p: { xs: 2, sm: 3 }, maxWidth: 720 }}><Stack spacing={2}><Typography variant="h6">Farm profile and regional preferences</Typography><TextField label="Farm name" value={values.name} disabled={role !== 'admin'} onChange={(event) => update('name', event.target.value)}/><TextField label="Farm manager" value={values.manager_name} disabled={role !== 'admin'} onChange={(event) => update('manager_name', event.target.value)}/><TextField label="Mobile number" value={values.mobile_number} disabled={role !== 'admin'} onChange={(event) => update('mobile_number', event.target.value)}/><TextField select label="Language" value={values.language} disabled={role !== 'admin'} onChange={(event) => update('language', event.target.value)}><MenuItem value="en">English</MenuItem><MenuItem value="mr">मराठी</MenuItem></TextField><TextField label="Time zone" value={values.timezone} disabled={role !== 'admin'} onChange={(event) => update('timezone', event.target.value)}/><TextField label="Currency" value={values.currency} disabled helperText="INR (₹)"/><FormControlLabel control={<Checkbox checked={values.viewer_exports_enabled} disabled={role !== 'admin'} onChange={(event) => update('viewer_exports_enabled', event.target.checked)}/>} label="Allow Viewer users to export reports"/>{role === 'admin' && <Button variant="contained" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving...' : 'Save settings'}</Button>}</Stack></Paper>}<Snackbar open={!!notice} autoHideDuration={3500} onClose={() => setNotice('')} message={notice}/></Stack>
}

function AppShell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const mobile = useMediaQuery('(max-width:900px)')
  const logout = async () => {
    setLogoutError('')
    try {
      await api.post('/auth/logout')
      queryClient.clear()
      onLogout()
      navigate('/login', { replace: true })
    } catch {
      setLogoutError('Could not sign out because the server could not be reached. Please try again.')
    }
  }
  const activeModule = modules.find((item) => location.pathname === `/${item.key}`)
  const pageTitle = location.pathname === '/' ? 'Dashboard' : location.pathname === '/quick-milk' ? 'Quick milk entry' : activeModule?.label ?? (location.pathname === '/users' ? 'User Management' : location.pathname === '/reports' ? 'Reports & Analytics' : 'Farm Settings')
  const nav = useMemo(() => [
    { key: '/', label: 'Dashboard', icon: <DashboardOutlined/> },
    { key: '/reports', label: 'Reports & Analytics', icon: <BarChartOutlined/> },
    { key: '/quick-milk', label: 'Quick milk entry', icon: <AgricultureOutlined/> },
    ...modules.map((item) => ({ key: `/${item.key}`, label: item.label, icon: item.icon })),
    { key: '/users', label: 'User Management', icon: <PeopleOutlined/> },
    { key: '/settings', label: 'Farm Settings', icon: <SettingsOutlined/> },
  ], [])
  const drawer = <Stack sx={{ width: 258, p: 1.5, height: '100%', overflowY: 'auto' }} spacing={0.5}><Typography variant="h6" color="primary.main" fontWeight={900} px={1.5} py={1.5}>DairyFarm</Typography>{nav.map((item) => <Button key={item.key} startIcon={item.icon} onClick={() => { navigate(item.key); setOpen(false) }} sx={{ width: '100%', minWidth: 0, whiteSpace: 'normal', textAlign: 'left', lineHeight: 1.25, justifyContent: 'flex-start', color: location.pathname === item.key ? 'primary.dark' : 'text.primary', bgcolor: location.pathname === item.key ? 'primary.light' : 'transparent', px: 2, '& .MuiButton-startIcon': { flexShrink: 0 } }}>{item.label}</Button>)}</Stack>
  return <Box sx={{ display: 'flex', minHeight: '100vh', width: '100%' }}>{!mobile && <Drawer variant="permanent" open sx={{ width: 258, flexShrink: 0, '& .MuiDrawer-paper': { width: 258, boxSizing: 'border-box', position: 'relative', height: '100vh' } }}><Box sx={{ width: 258, borderRight: '1px solid', borderColor: 'divider', height: '100vh' }}>{drawer}</Box></Drawer>}<Box component="section" sx={{ flex: '1 1 0', minWidth: 0 }}><AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}><Toolbar>{mobile && <IconButton aria-label="Open navigation menu" onClick={() => setOpen(true)}><MenuOutlined/></IconButton>}<Typography variant="h6" flex={1} fontWeight={800} title={pageTitle} sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pageTitle}</Typography><IconButton aria-label="Notifications" onClick={() => navigate('/notifications')}><NotificationsNoneOutlined/></IconButton><Avatar sx={{ width: 36, height: 36, bgcolor: 'primary.light', color: 'primary.dark', ml: 1 }}>{user.name[0]}</Avatar><IconButton aria-label="Logout" onClick={logout}><LogoutOutlined/></IconButton></Toolbar></AppBar>{mobile && <Drawer open={open} onClose={() => setOpen(false)}>{drawer}</Drawer>}<Box component="main" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 1440, mx: 'auto' }}>{logoutError && <Alert severity="error" sx={{ mb: 2 }}>{logoutError}</Alert>}<Routes><Route path="/" element={<DashboardPage user={user}/>}/><Route path="/reports" element={<ReportsPage/>}/><Route path="/quick-milk" element={<BulkMilkPage role={user.role}/>}/>{modules.map((item) => <Route key={item.key} path={`/${item.key}`} element={item.key === 'notifications' ? <NotificationsPage role={user.role}/> : <ResourcePage module={item} role={user.role}/>}/>)}<Route path="/users" element={<UsersPage role={user.role}/>}/><Route path="/settings" element={<SettingsPage role={user.role}/>}/><Route path="*" element={<DashboardPage user={user}/>}/></Routes></Box></Box></Box>
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)
  const [queued, setQueued] = useState(getOfflineQueueCount())
  useEffect(() => {
    const timer = window.setInterval(() => setQueued(getOfflineQueueCount()), 2000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const handleOnline = async () => {
      setOnline(true)
      const synced = await syncOfflineQueue()
      setQueued(getOfflineQueueCount())
      if (synced > 0) window.location.reload()
    }
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    if (navigator.onLine && getOfflineQueueCount() > 0) handleOnline()
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline) }
  }, [])
  useEffect(() => { api.get('/auth/me').then(({ data }) => setUser(data)).catch(() => setUser(null)).finally(() => setChecking(false)) }, [])
  if (checking) return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><CircularProgress/></Box>
  return <><Snackbar open={!online || queued > 0} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}><Alert severity={online ? 'info' : 'warning'}>{online ? `${queued} offline change(s) waiting to synchronize.` : `You are offline. ${queued} change(s) are queued locally; no server record is confirmed yet.`}</Alert></Snackbar><Routes><Route path="/login" element={user ? <Navigate to="/" replace/> : <LoginPage onLogin={setUser}/>}/><Route path="/register" element={user ? <Navigate to="/" replace/> : <RegisterPage onLogin={setUser}/>}/><Route path="/forgot-password" element={<ForgotPasswordPage/>}/><Route path="/reset-password" element={<ResetPasswordPage/>}/><Route path="/*" element={user ? <AppShell user={user} onLogout={() => setUser(null)}/> : <Navigate to="/login" replace/>}/></Routes></>
}
