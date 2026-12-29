import { createBrowserRouter } from 'react-router'
import { AuditPage } from '../features/audit/AuditPage'
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage'
import { LoginPage } from '../features/auth/LoginPage'
import { NewPasswordPage } from '../features/auth/NewPasswordPage'
import { RequireAuth } from '../features/auth/RequireAuth'
import { InstitutionGate } from '../features/institutions/InstitutionGate'
import { NewPatientPage } from '../features/patients/NewPatientPage'
import { PatientPage } from '../features/patients/PatientPage'
import { PatientsPage } from '../features/patients/PatientsPage'
import { PayersPage } from '../features/payers/PayersPage'
import { ProfessionalPage } from '../features/professionals/ProfessionalPage'
import { ProfessionalsPage } from '../features/professionals/ProfessionalsPage'
import { AgendaPage } from '../features/schedule/AgendaPage'
import { DayPanelPage } from '../features/day-panel/DayPanelPage'
import { MyDayPage } from '../features/day-panel/MyDayPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { GroupPage } from '../features/groups/GroupPage'
import { GroupsPage } from '../features/groups/GroupsPage'
import { ServicesPage } from '../features/services/ServicesPage'
import { AuthorizationsPage } from '../features/authorizations/AuthorizationsPage'
import { BillingPage } from '../features/billing/BillingPage'
import { InpatientPage } from '../features/inpatient/InpatientPage'
import { MedicationPage } from '../features/medication/MedicationPage'
import { RoundPage } from '../features/medication/RoundPage'
import { AppLayout } from './AppLayout'
import { HomePage } from './HomePage'
import { NotFoundPage } from './NotFoundPage'

// Las direcciones van en español: la persona las ve en el navegador y en los mails.
export const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <RequireAuth>
        <InstitutionGate>
          <AppLayout />
        </InstitutionGate>
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'panel', element: <DayPanelPage /> },
      { path: 'mi-dia', element: <MyDayPage /> },
      { path: 'agenda', element: <AgendaPage /> },
      { path: 'pacientes', element: <PatientsPage /> },
      { path: 'pacientes/nuevo', element: <NewPatientPage /> },
      { path: 'pacientes/:patientId', element: <PatientPage /> },
      { path: 'profesionales', element: <ProfessionalsPage /> },
      { path: 'profesionales/:professionalId', element: <ProfessionalPage /> },
      { path: 'obras-sociales', element: <PayersPage /> },
      { path: 'grupos', element: <GroupsPage /> },
      { path: 'prestaciones', element: <ServicesPage /> },
      { path: 'autorizaciones', element: <AuthorizationsPage /> },
      { path: 'prefacturacion', element: <BillingPage /> },
      { path: 'internacion', element: <InpatientPage /> },
      { path: 'medicacion', element: <MedicationPage /> },
      { path: 'ronda', element: <RoundPage /> },
      { path: 'grupos/:activityId', element: <GroupPage /> },
      { path: 'auditoria', element: <AuditPage /> },
      { path: 'configuracion', element: <SettingsPage /> },
    ],
  },
  { path: '/ingresar', element: <LoginPage /> },
  { path: '/recuperar-contrasena', element: <ForgotPasswordPage /> },
  { path: '/nueva-contrasena', element: <NewPasswordPage /> },
  { path: '*', element: <NotFoundPage /> },
])
