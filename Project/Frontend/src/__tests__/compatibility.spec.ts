import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { useAdminStore } from '@/stores/adminStore'
import LoginView from '@/pages/Auth/LoginView.vue'
const user={id:1,email:'admin@example.com',role:'admin' as const,active:true,firstName:'Admin',lastName:'',institution:'',jobTitle:'',funktion:''}
beforeEach(()=>{setActivePinia(createPinia());sessionStorage.clear()})
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})
it('legt Benutzer ueber den geschuetzten Admin-Endpunkt an und behaelt die Admin-Sitzung',async()=>{
 const auth=useAuthStore();auth.token='admin-jwt';auth.user=user
 const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:2,message:'Erstellt'}),{status:201}))
 vi.stubGlobal('fetch',mock)
 expect((await useAdminStore().createUser({email:'new@example.com',password:'Test1234!',role:'admin'}))?.id).toBe(2)
 const [url,options]=mock.mock.calls[0]!
 expect(new URL(String(url), 'http://localhost').pathname).toBe('/api/admin/users');expect(options.method).toBe('POST')
 expect(new Headers(options.headers).get('Authorization')).toBe('Bearer admin-jwt')
 expect(JSON.parse(options.body).role).toBe('admin');expect(auth.token).toBe('admin-jwt')
})
it('zeigt den Fehler der Admin-Erstellung im Admin-Store',async()=>{
 const auth=useAuthStore();auth.token='admin-jwt';auth.user=user
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{code:'EMAIL_ALREADY_REGISTERED',message:'E-Mail existiert'}}),{status:409})))
 const admin=useAdminStore();expect(await admin.createUser({email:'new@example.com',password:'Test1234!'})).toBeUndefined()
 expect(admin.error).toBe('E-Mail existiert');expect(auth.token).toBe('admin-jwt')
})
it('leert Profil, JWT und sessionStorage nach erfolgreichem Passwortwechsel',async()=>{
 const auth=useAuthStore();auth.token='old-jwt';auth.user=user;sessionStorage.setItem('cadence.jwt','old-jwt')
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({message:'Geändert'}),{status:200})))
 expect(await auth.changePassword('Old1234!','New1234!')).toBeTruthy()
 expect(auth.isAuth).toBe(false);expect(auth.user).toBeNull();expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
})
it('ein fehlgeschlagener Passwortwechsel meldet keinen Erfolg und behaelt die Sitzung',async()=>{
 const auth=useAuthStore();auth.token='old-jwt';auth.user=user;sessionStorage.setItem('cadence.jwt','old-jwt')
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{code:'INVALID_PASSWORD',message:'Ungültiges Passwort'}}),{status:400})))
 expect(await auth.changePassword('Old1234!','invalid')).toBeUndefined()
 expect(auth.token).toBe('old-jwt');expect(sessionStorage.getItem('cadence.jwt')).toBe('old-jwt');expect(auth.error).toBe('Ungültiges Passwort')
})
it('zeigt auf der Loginseite den Grund der erneuten Anmeldung',async()=>{
 const router=createRouter({history:createMemoryHistory(),routes:[{path:'/login',component:LoginView}]})
 await router.push('/login?reason=password-changed');await router.isReady()
 const wrapper=mount(LoginView,{global:{plugins:[router],stubs:{BgAuth:true,Logo:true}}})
 expect(wrapper.get('[role="status"]').text()).toContain('Bitte melde dich mit deinem neuen Passwort an.')
 wrapper.unmount()
})
