<script setup lang="ts">
import 'uno.css'
import { ref } from 'vue'
import browser from 'webextension-polyfill'
import BookmarkEditor from '~/components/BookmarkEditor.vue'
import OmniPalette from '~/omni/components/OmniPalette.vue'
import type { BookmarkEditorData, ContentOverlayMessage } from '~/types/menu'

const bookmarkInfo = ref<BookmarkEditorData | null>(null)
const bookmarkEditorKey = ref(0)
const isOmniVisible = ref(false)
const omniInitialQuery = ref('')

function closeBookmarkEditor() {
  bookmarkInfo.value = null
}

function openOmniPalette(query = '') {
  bookmarkInfo.value = null
  omniInitialQuery.value = query
  isOmniVisible.value = true
}

function toggleOmniPalette(query = '') {
  if (isOmniVisible.value) {
    isOmniVisible.value = false
    omniInitialQuery.value = ''
    return
  }

  openOmniPalette(query)
}

function closeOmniPalette() {
  isOmniVisible.value = false
  omniInitialQuery.value = ''
}

browser.runtime.onMessage.addListener((message: ContentOverlayMessage, sender) => {
  if (sender.id !== browser.runtime.id)
    return

  if (message.type === 'openBookmarkEditor') {
    bookmarkEditorKey.value += 1
    bookmarkInfo.value = message.data
    isOmniVisible.value = false
    return Promise.resolve(true)
  }

  if (message.type === 'toggleOmniPalette') {
    toggleOmniPalette(message.query)
    return Promise.resolve(true)
  }
})
</script>

<template>
  <div class="extension-overlay-root">
    <BookmarkEditor
      v-if="bookmarkInfo"
      :key="bookmarkEditorKey"
      v-bind="bookmarkInfo"
      @save="closeBookmarkEditor"
      @cancel="closeBookmarkEditor"
    />

    <OmniPalette
      v-if="isOmniVisible"
      :initial-query="omniInitialQuery"
      @close="closeOmniPalette"
    />
  </div>
</template>

<style scoped>
.extension-overlay-root {
  position: relative;
  z-index: 2147483645;
}
</style>
