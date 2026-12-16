<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import PopUpLayout from '@/components/layout/PopUpLayout.vue'
import type { PatchModuleRequest } from '@/types/module.ts'

const props = defineProps<{
  code: string
  title: string
  description: string | null
  learningObjectives: string[]
  saving?: boolean
}>()

const form = reactive({
  code: props.code,
  title: props.title,
  description: props.description ?? '',
})

const validationError = ref<string | null>(null)
const canSave = computed(
  () => !props.saving && Boolean(form.code.trim()) && Boolean(form.title.trim()),
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update', value: PatchModuleRequest): void
}>()

function onClose() {
  if (props.saving) return
  emit('close')
}

function onUpdate() {
  if (props.saving) return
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
  emit('update', {
    code: form.code.trim(),
    title: form.title.trim(),
    description: form.description,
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
    <p v-if="validationError" role="alert" class="text-[var(--error-color)] text-xs my-2">
      {{ validationError }}
    </p>
    <slot />
  </PopUpLayout>
</template>
