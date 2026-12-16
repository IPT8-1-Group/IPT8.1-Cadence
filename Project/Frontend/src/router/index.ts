import { createRouter, createWebHistory } from 'vue-router'
import LandingView from '@/pages/Landing/LandingView.vue'
import LoginView from '@/pages/Auth/LoginView.vue'
import RegisterRequestView from '@/pages/Auth/RegisterRequestView.vue'
import DashboardView from '@/pages/Dashboard/DashboardView.vue'
import ModulesView from '@/pages/Modules/ModulesView.vue'
import ModuleDetailView from '@/pages/Modules/ModuleDetailView.vue'
import RegistrationRequestsView from '@/pages/Admin/RegistrationRequestsView.vue'
import UsersView from '@/pages/Admin/UsersView.vue'
import NotFoundView from '@/pages/NotFoundView.vue'
import DetailedPlanningView from '@/pages/Courses/DetailedPlanningView.vue'
import OutlinePlanningView from '@/pages/Courses/OutlinePlanningView.vue'
import Settings from '@/pages/Settings/SettingsView.vue'
import { useAuthStore } from '@/stores/authStore.ts'
import SetPasswordView from '@/pages/Auth/SetPasswordView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      name: 'Landingpage',
      path: '/',
      component: LandingView,
      meta: { requiresAuth: false },
    },
    {
      name: 'Login',
      path: '/login',
      component: LoginView,
      meta: { requiresAuth: false },
    },
    {
      name: 'Register',
      path: '/register',
      component: RegisterRequestView,
      meta: { requiresAuth: false },
    },
    {
      path: '',
      meta: { requiresAuth: true, userOnly: true },
      children: [
        { name: 'Dashboard', path: '/dashboard', component: DashboardView },
        { name: 'Modules', path: '/modules', component: ModulesView },
        { name: 'ModuleDetail', path: '/moduledetail/:id', component: ModuleDetailView },
        { name: 'DetailedPlanning', path: '/detailedplanning/:id', component: DetailedPlanningView },
        { name: 'OutlinePlanning', path: '/outlinePlanning/:id', component: OutlinePlanningView },
      ],
    },
    {
      path: '/admin',
      redirect: { name: 'RegistrationRequest' },
      meta: { requiresAuth: true, adminOnly: true },
      children: [
        { name: 'RegistrationRequest', path: '/registrationrequest', component: RegistrationRequestsView },
        { name: 'Users', path: '/users', component: UsersView },
      ],
    },
    {
      name: 'SetPassword',
      path: '/set-password',
      component: SetPasswordView,
      meta: { requiresAuth: false },
    },
    {
      name: 'Settings',
      path: '/settings',
      component: Settings,
      meta: { requiresAuth: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: NotFoundView,
      meta: { requiresAuth: false },
    },
  ],
})

router.beforeEach((to) => {
  const authStore = useAuthStore()

  // main.ts restores the JWT session and profile before installing the router.
  if (to.meta.requiresAuth && !authStore.isAuth) {
    return { name: 'Login' }
  }

  const home = authStore.isAdmin ? 'RegistrationRequest' : 'Dashboard'

  if (authStore.isAuth && (to.name === 'Landingpage' || to.name === 'Login')) {
    return { name: home }
  }

  if (to.meta.adminOnly && !authStore.isAdmin) {
    return { name: 'Dashboard' }
  }

  if (to.meta.userOnly && authStore.isAdmin) {
    return { name: 'RegistrationRequest' }
  }
})

export default router
