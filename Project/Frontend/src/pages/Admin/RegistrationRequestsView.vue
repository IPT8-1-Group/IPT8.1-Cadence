<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import ContextMenu from 'primevue/contextmenu'
import AuthNavbar from '@/components/layout/AuthNavbar.vue'
import SectionComp from '@/components/ui/SectionComp.vue'
import { useAdminStore } from '@/stores/adminStore.ts'
import SubmitButton from '@/components/ui/SubmitButton.vue'


const adminStore = useAdminStore()

const search = ref('')
const activeTab = ref<'pending' | 'approved' | 'rejected'>('pending')
const selectedId = ref<number | null>(null)
const submitting = ref(false)

const requests = computed(() => adminStore.accessRequests ?? [])

onMounted(async () => {
  await adminStore.getAccessRequests()
  if (filteredRequests.value.length) {
    selectedId.value = filteredRequests.value[0]?.id ?? null
  }
})

const pendingCount = computed(() => requests.value.filter((r) => r.status === 'pending').length)

const filteredRequests = computed(() => {
  const q = search.value.trim().toLowerCase()
  return requests.value.filter((r) => {
    if (r.status !== activeTab.value) return false
    if (!q) return true
    const name = `${r.firstName} ${r.lastName}`.toLowerCase()
    return (
      name.includes(q) ||
      r.institution.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.jobTitle || r.funktion || '').toLowerCase().includes(q)
    )
  })
})

const selected = computed(() => requests.value.find((r) => r.id === selectedId.value) ?? null)

watch(filteredRequests, (list) => {
  if (!list.some((r) => r.id === selectedId.value)) {
    selectedId.value = list[0]?.id ?? null
  }
})

function getInitials(first = '', last = '') {
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase() || '?'
}

function formatDate(val: string) {
  if (!val) return '-'
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(val)) return val
  const d = new Date(val)
  if (isNaN(d.getTime())) return val
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return `${day}.${month}.${d.getFullYear()}`
}

const statusMap: Record<string, { label: string; class: string }> = {
  pending: {
    label: 'Offen',
    class: 'bg-[var(--primary-color-light)] text-[var(--primary-color)]',
  },
  approved: {
    label: 'Genehmigt',
    class:
      'bg-[color-mix(in_srgb,var(--success-color)_15%,transparent)] text-[var(--success-color)]',
  },
  rejected: {
    label: 'Abgelehnt',
    class: 'bg-[var(--error-color-light)] text-[var(--error-color)]',
  },
  expired: {
    label: 'Link abgelaufen',
    class: 'bg-amber-500/15 text-amber-600',
  },
}

function getStatusBadge(req: { status: string; linkExpired?: boolean }) {
  if (req.status === 'pending' && req.linkExpired) return statusMap.expired
  return statusMap[req.status]
}

async function handleApprove() {
  if (!selected.value) return
  submitting.value = true
  const res = await adminStore.approveAccessRequest(selected.value.id)
  submitting.value = false
  if (res && filteredRequests.value[0]) {
    selectedId.value = filteredRequests.value[0].id
  }
}

async function handleReject() {
  if (!selected.value) return
  submitting.value = true
  const res = await adminStore.rejectAccessRequest(selected.value.id)
  submitting.value = false
  if (res && filteredRequests.value[0]) {
    selectedId.value = filteredRequests.value[0].id
  }
}

const contextMenu = ref<InstanceType<typeof ContextMenu> | null>(null)
const menuItems = computed(() => {
  const req = selected.value
  if (!req) return []
  const details = {
    label: 'Details anzeigen',
    icon: 'fa-solid fa-eye',
    command: () => document.getElementById('admin-details')?.scrollIntoView({ block: 'nearest' }),
  }
  if (req.status !== 'pending') return [details]
  return [
    details,
    {
      label: req.linkExpired ? 'Erneut genehmigen' : 'Genehmigen',
      icon: 'fa-solid fa-check',
      command: handleApprove,
      disabled: submitting.value,
    },
    {
      label: 'Ablehnen',
      icon: 'fa-solid fa-xmark',
      command: handleReject,
      disabled: submitting.value,
    },
  ]
})

watch(selectedId, () => contextMenu.value?.hide())

async function openMenu(event: MouseEvent, id: number) {
  selectedId.value = id
  await nextTick()
  contextMenu.value?.show(event)
}
</script>

<template>
  <ContextMenu ref="contextMenu" :model="menuItems" />
  <AuthNavbar></AuthNavbar>

  <SectionComp>
    <div class="px-4 py-8 sm:px-8">
      <header class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div class="flex items-center justify-center sm:justify-start gap-4 min-w-0">
  <div
    class="hidden sm:flex w-14 h-14 rounded-2xl items-center justify-center shrink-0 bg-[var(--primary-color-light)] text-[var(--primary-color)]"
  >
    <i class="fa-solid fa-user-group text-2xl"></i>
  </div>

  <h1 class="text-2xl sm:text-3xl font-bold text-[var(--primary-color)] truncate">
    Anfragen
  </h1>
</div>

        <label
          class="flex h-11 w-full sm:w-72 items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] px-3.5 text-sm text-[var(--text-color-light)] shrink-0"
        >
          <i class="fa-solid fa-magnifying-glass text-sm shrink-0"></i>
          <input
            v-model="search"
            type="text"
            placeholder="Anfragen suchen ..."
            class="w-full min-w-0 bg-transparent text-sm text-[var(--text-color)] placeholder:text-[var(--text-color-light)] outline-none"
          />
        </label>
      </header>

      <div
        v-if="adminStore.error"
        class="mb-6 flex items-center gap-2.5 rounded-xl border border-[var(--error-color)] bg-[var(--error-color-light)] px-4 py-3 text-sm text-[var(--error-color)]"
      >
        <i class="fa-solid fa-circle-exclamation shrink-0"></i>
        <span>{{ adminStore.error }}</span>
      </div>

      <div class="border-b border-[var(--border-color)] flex items-center gap-6 sm:gap-8">
        <button
          type="button"
          @click="activeTab = 'pending'"
          class="pb-3 text-sm font-semibold transition-colors duration-150 cursor-pointer border-b-[3px]"
          :class="
            activeTab === 'pending'
              ? 'text-[var(--primary-color)] border-[var(--primary-color)]'
              : 'text-[var(--text-color-light)] border-transparent hover:text-[var(--text-color)]'
          "
        >
          Offen ({{ pendingCount }})
        </button>

        <button
          type="button"
          @click="activeTab = 'approved'"
          class="pb-3 text-sm font-semibold transition-colors duration-150 cursor-pointer border-b-[3px]"
          :class="
            activeTab === 'approved'
              ? 'text-[var(--primary-color)] border-[var(--primary-color)]'
              : 'text-[var(--text-color-light)] border-transparent hover:text-[var(--text-color)]'
          "
        >
          Genehmigt
        </button>

        <button
          type="button"
          @click="activeTab = 'rejected'"
          class="pb-3 text-sm font-semibold transition-colors duration-150 cursor-pointer border-b-[3px]"
          :class="
            activeTab === 'rejected'
              ? 'text-[var(--primary-color)] border-[var(--primary-color)]'
              : 'text-[var(--text-color-light)] border-transparent hover:text-[var(--text-color)]'
          "
        >
          Abgelehnt
        </button>
      </div>

      <div
        v-if="adminStore.loading && !adminStore.accessRequests"
        class="mt-6 flex items-center justify-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] p-10 text-sm text-[var(--text-color-light)]"
      >
        <i class="fa-solid fa-spinner fa-spin"></i>
        <span>Anfragen werden geladen ...</span>
      </div>

      <div v-else class="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-6 mt-6 items-start">
        <div class="contents max-lg:[&>[data-selected=true]~div]:order-2 lg:col-span-6 lg:flex lg:flex-col lg:gap-3">
          <div
            v-for="req in filteredRequests"
            :key="req.id"
            :data-selected="selectedId === req.id"
            role="button"
            tabindex="0"
            :aria-expanded="selectedId === req.id"
            @keydown.enter.prevent="selectedId = req.id"
            @keydown.space.prevent="selectedId = req.id"
            @click="selectedId = req.id"
            @contextmenu.prevent="openMenu($event, req.id)"
            :class="
              selectedId === req.id
                ? 'border-[var(--primary-color)] bg-[var(--hover-light-color)] shadow-sm max-lg:rounded-b-none max-lg:border-b-0 max-lg:transform-none! max-lg:[&_.fa-chevron-right]:rotate-90'
                : 'border-[var(--border-color)] bg-[var(--surface-color)] hover:bg-[var(--hover-light-color)]'
            "
            class="flex items-center justify-between p-4 rounded-2xl border transition duration-150 cursor-pointer gap-4"
          >
            <div class="flex items-center gap-3.5 min-w-0">
              <div
                class="w-12 h-12 rounded-xl bg-[var(--primary-color-light)] text-[var(--primary-color)] font-bold text-base flex items-center justify-center shrink-0"
              >
                {{ getInitials(req.firstName, req.lastName) }}
              </div>
              <div class="min-w-0">
                <h3 class="font-bold text-base text-[var(--primary-color)] truncate">
                  {{ req.firstName }} {{ req.lastName }}
                </h3>
                <p class="text-xs sm:text-sm text-[var(--text-color-light)] truncate mt-0.5">
                  {{ req.institution }}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-3 shrink-0">
              <span
                v-if="req.status === 'pending' && req.linkExpired"
                class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600"
              >
                Link abgelaufen
              </span>
              <span class="hidden sm:inline text-sm font-medium text-[var(--text-color)]">
                {{ formatDate(req.createdAt) }}
              </span>
              <i class="fa-solid fa-chevron-right text-xs text-[var(--text-color-light)]"></i>
            </div>
          </div>

          <div
            v-if="filteredRequests.length === 0"
            class="flex flex-col items-center justify-center p-8 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] text-center text-[var(--text-color-light)]"
          >
            <i class="fa-solid fa-magnifying-glass text-2xl mb-2"></i>
            <p class="text-sm font-medium text-[var(--text-color)]">Keine Anfragen gefunden</p>
            <p class="text-xs mt-1">In dieser Ansicht sind derzeit keine Einträge vorhanden.</p>
          </div>
        </div>

        <div id="admin-details" class="max-lg:order-1 lg:col-span-6">
          <div
            v-if="selected"
            class="border border-[var(--border-color)] bg-[var(--surface-color)] rounded-2xl p-4 sm:p-8 flex flex-col justify-between shadow-sm max-lg:-mt-3 max-lg:rounded-t-none max-lg:border-[var(--primary-color)] max-lg:[overflow-wrap:anywhere]"
          >
            <div class="flex items-center justify-end lg:justify-between gap-4 pb-3 lg:pb-6">
              <h2 class="hidden lg:block text-xl sm:text-2xl font-bold text-[var(--primary-color)] truncate">
                {{ selected.firstName }} {{ selected.lastName }}
              </h2>
              <span
                :class="getStatusBadge(selected)?.class"
                class="px-3 py-1 rounded-full text-xs font-semibold shrink-0"
              >
                {{ getStatusBadge(selected)?.label }}
              </span>
            </div>

            <div class="flex flex-col gap-4 py-2">
              <div class="flex items-center gap-3">
                <i
                  class="fa-regular fa-envelope text-[var(--text-color-light)] text-base w-5 text-center shrink-0"
                ></i>
                <span
                  class="text-xs sm:text-sm text-[var(--text-color-light)] w-24 sm:w-44 shrink-0"
                >
                  E-Mail-Adresse
                </span>
                <span class="text-xs sm:text-sm font-medium text-[var(--text-color)] break-all">
                  {{ selected.email }}
                </span>
              </div>

              <div class="flex items-center gap-3">
                <i
                  class="fa-solid fa-building-columns text-[var(--text-color-light)] text-base w-5 text-center shrink-0"
                ></i>
                <span
                  class="text-xs sm:text-sm text-[var(--text-color-light)] w-24 sm:w-44 shrink-0"
                >
                  Schule / Institution
                </span>
                <span class="text-xs sm:text-sm font-medium text-[var(--text-color)]">
                  {{ selected.institution }}
                </span>
              </div>

              <div class="flex items-center gap-3">
                <i
                  class="fa-solid fa-user-group text-[var(--text-color-light)] text-base w-5 text-center shrink-0"
                ></i>
                <span
                  class="text-xs sm:text-sm text-[var(--text-color-light)] w-24 sm:w-44 shrink-0"
                >
                  Funktion
                </span>
                <span class="text-xs sm:text-sm font-medium text-[var(--text-color)]">
                  {{ selected.jobTitle || selected.funktion || '-' }}
                </span>
              </div>

              <div class="flex items-center gap-3">
                <i
                  class="fa-regular fa-calendar text-[var(--text-color-light)] text-base w-5 text-center shrink-0"
                ></i>
                <span
                  class="text-xs sm:text-sm text-[var(--text-color-light)] w-24 sm:w-44 shrink-0"
                >
                  Eingegangen am
                </span>
                <span class="text-xs sm:text-sm font-medium text-[var(--text-color)]">
                  {{ formatDate(selected.createdAt) }}
                </span>
              </div>

              <div class="flex flex-col gap-1.5 pt-2">
                <div class="flex items-center gap-3">
                  <i
                    class="fa-regular fa-file-lines text-[var(--text-color-light)] text-base w-5 text-center shrink-0"
                  ></i>
                  <span class="text-xs sm:text-sm text-[var(--text-color-light)]">
                    Zusätzliche Informationen
                  </span>
                </div>
                <p class="text-xs sm:text-sm font-medium text-[var(--text-color)] pl-8">
                  {{ selected.additionalInformation || 'Keine Angaben' }}
                </p>
              </div>
            </div>

            <p
              v-if="selected.status === 'pending' && selected.linkExpired"
              class="mt-6 text-xs font-medium text-amber-600 bg-amber-500/10 rounded-xl px-4 py-2.5"
            >
              Genehmigt – Passwort-Link ist nach 24h abgelaufen.
            </p>

            <div
              v-if="selected.status === 'pending'"
              class="flex max-sm:flex-col max-sm:items-stretch sm:items-center gap-4 mt-8 pt-6 border-t border-[var(--border-color)]/60"
            >
              <button
                type="button"
                @click="handleReject"
                :disabled="submitting"
                class="lift-hover flex-1 py-2.5 px-4 rounded-xl border border-[var(--error-color)] bg-[var(--surface-color)] text-[var(--error-color)] text-sm font-medium hover:bg-[var(--error-color-light)] disabled:opacity-50 transition duration-200 cursor-pointer text-center"
              >
                Ablehnen
              </button>

              <SubmitButton
                class="flex-1"
                :title="selected.linkExpired ? 'Erneut genehmigen' : 'Genehmigen' "
                @click="handleApprove"
                :disabled="submitting"
              ></SubmitButton>
            </div>

            <div
              v-else
              class="flex items-center justify-center gap-2 mt-8 pt-6 border-t border-[var(--border-color)]/60 text-sm text-[var(--text-color-light)]"
            >
              <i
                :class="
                  selected.status === 'approved'
                    ? 'fa-solid fa-circle-check text-[var(--success-color)]'
                    : 'fa-solid fa-circle-xmark text-[var(--error-color)]'
                "
              ></i>
              <span>
                {{
                  selected.status === 'approved'
                    ? 'Diese Anfrage wurde genehmigt.'
                    : 'Diese Anfrage wurde abgelehnt.'
                }}
              </span>
            </div>
          </div>

          <div
            v-else
            class="border border-[var(--border-color)] bg-[var(--surface-color)] rounded-2xl p-8 hidden lg:flex flex-col items-center justify-center text-center text-[var(--text-color-light)]"
          >
            <i class="fa-regular fa-id-card text-4xl mb-3"></i>
            <p class="text-sm font-medium text-[var(--text-color)]">Keine Anfrage ausgewählt</p>
            <p class="text-xs mt-1">
              Wähle eine Anfrage aus der Liste aus, um die Details anzuzeigen.
            </p>
          </div>
        </div>
      </div>
    </div>
  </SectionComp>
</template>
