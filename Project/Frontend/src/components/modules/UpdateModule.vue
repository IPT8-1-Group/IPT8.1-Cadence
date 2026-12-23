<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PopUpLayout from '@/components/layout/PopUpLayout.vue'
import type { UpdateModuleRequest } from '@/types/module.ts'

const props = defineProps<{
  code: string
  title: string
  description: string | null
  learningObjectives: string[]
  assessments?: string[]
  externalUrl?: string | null
  saving?: boolean
}>()

const form = reactive({
  code: props.code,
  title: props.title,
  description: props.description ?? '',
  externalUrl: props.externalUrl ?? '',
  assessments: props.assessments?.length ? [...props.assessments] : [''],
})

function addAssessment() {
  if (!props.saving) form.assessments.push('')
}

const validationError = ref<string | null>(null)
const canSave = computed(
  () => !props.saving && Boolean(form.code.trim()) && Boolean(form.title.trim()),
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update', value: UpdateModuleRequest): void
}>()

function onClose() {
  if (props.saving) return
  emit('close')
}

function onUpdate() {
  if (!canSave.value) return
  validationError.value = null
  if (!form.code.trim() || !form.title.trim()) {
    validationError.value = 'Modulnummer und Titel dürfen nicht leer sein.'
    return
  }
  if (
    form.code.trim().length > 20 ||
    form.title.trim().length > 100 ||
    form.description.length > 255
  ) {
    validationError.value =
      'Modulnummer: maximal 20, Titel: maximal 100, Beschreibung: maximal 255 Zeichen.'
    return
  }
  if (form.assessments.some((value) => value.trim().length > 100)) {
    validationError.value = 'Eine Kurskontrolle darf maximal 100 Zeichen enthalten.'
    return
  }
  const externalUrl = form.externalUrl.trim()
  if (externalUrl) {
    try {
      const url = new URL(externalUrl)
      if (!['http:', 'https:'].includes(url.protocol) || externalUrl.length > 2048) throw new Error()
    } catch {
      validationError.value = 'Bitte eine gültige Modul-URL mit http:// oder https:// eingeben.'
      return
    }
  }
  emit('update', {
    code: form.code.trim(),
    title: form.title.trim(),
    description: form.description,
    externalUrl: externalUrl || null,
    assessments: form.assessments.map((value) => value.trim()).filter(Boolean),
  })
}
</script>

<template>
  <PopUpLayout
    title="Modul bearbeiten"
    :submit-text="saving ? 'Wird gespeichert …' : 'Änderungen speichern'"
    submit-icon="fa-check"
    :busy="saving"
    :submit-disabled="!canSave"
    @close="onClose"
    @submit="onUpdate"
  >
    <div class="grid grid-cols-[1fr_1.6fr] gap-4">
      <div>
        <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
          >Modulnummer *</label
        >
        <input
          required
          maxlength="20"
          :disabled="saving"
          v-model="form.code"
          type="text"
          placeholder="z. B. M321"
          class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
        />
      </div>
      <div>
        <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
          >Titel *</label
        >
        <input
          required
          maxlength="100"
          :disabled="saving"
          v-model="form.title"
          type="text"
          placeholder="z. B. Verteilte Systeme"
          class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
        />
      </div>
    </div>

    <div>
      <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
        >Beschreibung</label
      >
      <textarea
        v-model="form.description"
        maxlength="255"
        :disabled="saving"
        rows="3"
        placeholder="Worum geht es in diesem Modul?"
        class="focus:outline-1 outline-[var(--primary-color)] max-h-[250px] min-h-[100px] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
      ></textarea>
    </div>
    <div>
      <label for="module-external-url" class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]">
        Modul-URL
      </label>
      <input
        id="module-external-url"
        v-model="form.externalUrl"
        type="url"
        maxlength="2048"
        :disabled="saving"
        placeholder="https://www.modulbaukasten.ch/..."
        class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
      />
    </div>
    <div>
      <div class="mb-2 flex items-baseline gap-2">
        <span class="text-[15px] font-semibold text-[color:var(--primary-color)]">Kurskontrollen</span>
        <span class="text-sm text-[color:var(--text-color-light)]">Optional</span>
      </div>
      <div class="flex flex-col gap-2">
        <div v-for="(_, i) in form.assessments" :key="i" class="flex items-center gap-2">
          <input
            v-model="form.assessments[i]"
            :aria-label="`Kurskontrolle ${i + 1}`"
            type="text"
            maxlength="100"
            :disabled="saving"
            placeholder="z. B. Schriftliche Prüfung"
            class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
          />
          <button
            type="button"
            :disabled="saving"
            :aria-label="`Kurskontrolle ${i + 1} entfernen`"
            @click="form.assessments.splice(i, 1)"
            class="p-2 cursor-pointer text-[var(--error-color)] disabled:opacity-50"
          >
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>
      </div>
      <button
        type="button"
        :disabled="saving"
        @click="addAssessment"
        class="hover:text-[var(--secondary-color)] cursor-pointer select-none mt-3 flex items-center gap-1 text-[15px] font-semibold text-[color:var(--primary-color)] disabled:opacity-50"
      >
        <i class="fa-solid fa-plus" aria-hidden="true"></i>
        Kurskontrolle hinzufügen
      </button>
    </div>
    <p v-if="validationError" role="alert" class="text-[var(--error-color)] text-xs my-2">
      {{ validationError }}
    </p>
    <slot />
  </PopUpLayout>
</template>
