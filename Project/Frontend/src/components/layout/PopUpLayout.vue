<script lang="ts" setup>
import Svg from '@/components/ui/Svg.vue'

const props = defineProps<{
  title: string
  submitText: string
}>()

const emit = defineEmits<{
  (e: 'submit'): void
  (e: 'close'): void
}>()

function onSubmit() {
  emit('submit')
}

function onClose() {
  emit('close')
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-[color:color-mix(in_srgb,var(--text-color)_30%,transparent)] p-4 backdrop-blur-sm"
  >
    <form
      @keydown.esc.stop="onClose"
      @submit.prevent="onSubmit"
      class="max-h-[600px] overflow-y-auto flex h-fit w-full max-w-[640px] flex-col rounded-3xl bg-[color:var(--surface-color)] shadow-2xl font-[family-name:var(--font-family)]"
    >
      <div
        class="flex items-center justify-between border-b border-[color:var(--border-color)] px-7 py-6"
      >
        <div class="flex items-center gap-4">
          <h1 class="font-bold leading-tight text-[var(--primary-color)]">{{ props.title }}</h1>
        </div>
        <Svg
          @click.stop="onClose"
          class="lift-hover h-[35px] w-[35px] rounded-lg bg-[var(--primary-color-light)] text-[var(--primary-color)] cursor-pointer"
        >
          <i class="fa-solid fa-x"></i>
        </Svg>
      </div>

      <div class="space-y-5 px-7 py-6">
        <slot></slot>
      </div>

      <div
        class="flex flex-col items-end gap-3 border-t border-[color:var(--border-color)] bg-[color:var(--background-color)] px-7 py-4"
      >
        <div class="flex gap-3">
          <button
            type="button"
            @click.stop="onClose"
            class="lift-hover cursor-pointer transition duration-75 rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] hover:bg-[color:var(--hover-light-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--primary-color)]"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            class="lift-hover cursor-pointer inline-flex items-center gap-1 rounded-xl bg-[color:var(--primary-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--text-color-white)]"
          >
            <Svg>
              <i class="fa-solid fa-plus"></i>
            </Svg>
            {{ props.submitText }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>
