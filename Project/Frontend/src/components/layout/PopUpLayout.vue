
<script lang="ts" setup>
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  getCurrentInstance,
} from 'vue'
import Svg from '@/components/ui/Svg.vue'

const props = defineProps<{
  title: string
  submitText: string
  busy?: boolean
  submitDisabled?: boolean
  submitIcon?: string
  closeOnBackdrop?: boolean
}>()

const emit = defineEmits<{
  (e: 'submit'): void
  (e: 'close'): void
}>()

function onSubmit() {
  if (!props.busy && !props.submitDisabled) emit('submit')
}

function onClose() {
  if (!props.busy) emit('close')
}

const titleId = `cadence-popup-${getCurrentInstance()!.uid}`
const form = ref<HTMLFormElement | null>(null)
let previousFocus: HTMLElement | null = null
let previousOverflow = ''

function focusableElements() {
  return Array.from(
    form.value?.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, button, a[href], [tabindex]',
    ) ?? [],
  ).filter(
    (element) =>
      !element.matches(':disabled') && element.tabIndex >= 0,
  )
}

function trapFocus(event: KeyboardEvent) {
  const elements = focusableElements()
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!first || !last) {
    event.preventDefault()
    form.value?.focus()
  } else if (
    event.shiftKey &&
    (document.activeElement === first ||
      document.activeElement === form.value)
  ) {
    event.preventDefault()
    last.focus()
  } else if (
    !event.shiftKey &&
    (document.activeElement === last ||
      document.activeElement === form.value)
  ) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(async () => {
  previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  await nextTick()
  const input = focusableElements().find((element) =>
    element.matches('input, textarea, select'),
  )
  ;(input ?? form.value)?.focus()
})
onBeforeUnmount(() => {
  document.body.style.overflow = previousOverflow
  if (previousFocus?.isConnected) previousFocus.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      @click.self="closeOnBackdrop && onClose()"
      class="fixed inset-0 z-[1000] flex items-center justify-center bg-[color:color-mix(in_srgb,var(--text-color)_30%,transparent)] p-4 backdrop-blur-sm"
    >
      <form
        ref="form"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-busy="busy"
        tabindex="-1"
        @keydown.tab="trapFocus"
        @keydown.esc.stop.prevent="onClose"
        @submit.prevent="onSubmit"
        class="max-h-[min(600px,calc(100dvh-2rem))] overflow-hidden flex h-fit w-full max-w-[640px] flex-col rounded-3xl bg-[color:var(--surface-color)] shadow-2xl font-[family-name:var(--font-family)] "
      >

        <div
          class="flex shrink-0 items-center justify-between border-b border-[color:var(--border-color)] px-7 py-6"
        >
          <div class="flex items-center gap-4">
            <h1
              :id="titleId"
              class="font-bold leading-tight text-[var(--primary-color)]"
            >
              {{ props.title }}
            </h1>
          </div>
          <button
            type="button"
            aria-label="Schliessen"
            :disabled="busy"
            @click.stop="onClose"
            class="lift-hover h-[35px] w-[35px] rounded-lg bg-[var(--primary-color-light)] text-[var(--primary-color)] cursor-pointer disabled:opacity-50"
          >
            <Svg>
              <i class="fa-solid fa-x" aria-hidden="true"></i>
            </Svg>
          </button>
        </div>
        <div
          class="modal-scroll min-h-0 flex-1 overflow-y-auto space-y-5 px-7 py-6"
        >
          <slot></slot>
        </div>

        <div
          class="flex shrink-0 flex-col items-end gap-3 border-t border-[color:var(--border-color)] bg-[color:var(--background-color)] px-7 py-4"
        >
          <div class="flex flex-wrap justify-end gap-3">
            <slot name="actions"></slot>

            <button
              type="button"
              :disabled="busy"
              @click.stop="onClose"
              class="lift-hover cursor-pointer transition duration-75 rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] hover:bg-[color:var(--hover-light-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--primary-color)]"
            >
              Abbrechen
            </button>

            <button
              type="submit"
              :disabled="busy || submitDisabled"
              class="lift-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1 rounded-xl bg-[color:var(--primary-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--text-color-white)]"
            >
              <Svg>
                <i class="fa-solid" :class="submitIcon ?? 'fa-plus'" aria-hidden="true"></i>
              </Svg>
              {{ props.submitText }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </Teleport>
</template>
<style scoped>
.modal-scroll {
  scrollbar-width: thin;
  scrollbar-color: var(--border-color) transparent;
}
.modal-scroll::-webkit-scrollbar {
  width: 6px;
}
.modal-scroll::-webkit-scrollbar-track {
  margin-block: 12px;
  background: transparent;
}
.modal-scroll::-webkit-scrollbar-thumb {
  background: var(--border-color);
  border-radius: 999px;
}
.modal-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--primary-color);
}
</style>
