<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getActiveFeishuConfig, hasFeishuCredentials } from '~/logic/settings'

const configName = ref<string | null>(null)
const isLoading = ref(true)
const loadError = ref(false)

onMounted(async () => {
  try {
    const config = await getActiveFeishuConfig()
    configName.value = hasFeishuCredentials(config) ? config.name : null
  }
  catch {
    loadError.value = true
  }
  finally {
    isLoading.value = false
  }
})

// 打开选项页面
function openOptionsPage() {
  browser.runtime.openOptionsPage()
}

</script>

<template>
  <main class="w-[300px] px4 py5 text-center">
    <h1 class="text-lg font-bold mb4">無名云书签-收藏网址到飞书多维表格</h1>

    <p v-if="isLoading" role="status">正在读取飞书配置…</p>
    <div v-else-if="!configName" class="mb4">
      <p class="text-red-500 mb2">{{ loadError ? '读取飞书配置失败' : '请先完成飞书配置' }}</p>
      <button
        class="px4 py2 bg-blue-500 text-white rounded hover:bg-blue-600"
        @click="openOptionsPage"
      >
        前往配置
      </button>
    </div>

    <div v-else class="text-gray-600">
      <p class="mb2">当前配置：{{ configName }}</p>
      <p class="mb2">在网页中单击右键，点击"收藏当前网址到飞书多维表格"</p>
      <p class="text-sm">点击下方按钮修改配置</p>
      <button
        class="mt4 px3 py1 text-sm bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
        @click="openOptionsPage"
      >
        修改配置
      </button>
    </div>
  </main>
</template>
