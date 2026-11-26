import type { ComponentType } from 'react'
import { IconCode, IconCpu, IconKeyboard, IconMic, IconNetwork, IconSpark, IconVolume } from './icons'

export type SettingsSectionId = 'assistants' | 'providers' | 'remote' | 'voice' | 'git' | 'shortcuts' | 'notifications'

type SettingsSection = {
  id: SettingsSectionId
  title: string
  description: string
  icon: ComponentType<{ size?: number }>
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'assistants', title: '智能体助理', description: '创建、编辑和邀请助理', icon: IconSpark },
  { id: 'providers', title: 'AI 提供商账户', description: '填写示例参数并检查配置', icon: IconCpu },
  { id: 'remote', title: '远程主机连接', description: '添加和查看已连接的主机', icon: IconNetwork },
  { id: 'voice', title: '语音', description: '选择输入设备和语音方式', icon: IconMic },
  { id: 'git', title: 'Git 和源代码控制', description: '配置默认基准分支', icon: IconCode },
  { id: 'shortcuts', title: '快捷键', description: '配置新建讨论和语音输入', icon: IconKeyboard },
  { id: 'notifications', title: '通知消息', description: '设置审批和任务进展通知', icon: IconVolume },
]

const LEGACY: Record<string, SettingsSectionId> = { agents: 'assistants', backends: 'providers', hosts: 'remote' }

export function resolveSettingsSection(focus: string | null | undefined): SettingsSectionId {
  return SETTINGS_SECTIONS.find((section) => section.id === focus)?.id ?? (focus ? LEGACY[focus] : undefined) ?? 'providers'
}
