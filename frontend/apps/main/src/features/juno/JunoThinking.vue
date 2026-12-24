<template>
  <!-- As Meta AI waits: three dots, joined after a moment by a word with light passing over it. -->
  <div role="status">
    <p v-if="label && named" class="juno-shimmer mb-1 text-sm leading-5">{{ label }}</p>
    <span class="flex h-[22px] w-[22px] items-center justify-between" aria-hidden="true">
      <span v-for="n in 3" :key="n" class="juno-dot" />
    </span>
    <span v-if="!label || !named" class="sr-only">{{ t('juno.thinking') }}</span>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const NAMED_AFTER_MS = 500

defineProps({
  // What is being done. Without it only the dots show, under an answer being written.
  label: { type: String, default: '' }
})

const { t } = useI18n()
const named = ref(false)
const timer = setTimeout(() => (named.value = true), NAMED_AFTER_MS)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style scoped lang="scss">
.juno-shimmer {
  background-image: linear-gradient(
    90deg,
    hsl(var(--foreground)) 0%,
    hsl(var(--foreground) / 0.25) 44%,
    hsl(var(--foreground)) 100%
  );
  background-size: 200% 100%;
  background-clip: text;
  color: transparent;
  animation: juno-shimmer 2s linear infinite;
}

.juno-dot {
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  background-color: hsl(var(--muted-foreground));
  animation: juno-dot 1.2s ease-in-out infinite;

  &:nth-child(2) {
    animation-delay: 0.15s;
  }

  &:nth-child(3) {
    animation-delay: 0.3s;
  }
}

@keyframes juno-shimmer {
  from {
    background-position-x: 200%;
  }

  to {
    background-position-x: -200%;
  }
}

@keyframes juno-dot {
  0%,
  60%,
  100% {
    opacity: 0.35;
  }

  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .juno-shimmer {
    background: none;
    color: inherit;
    animation: none;
  }

  .juno-dot {
    animation: none;
  }
}
</style>
