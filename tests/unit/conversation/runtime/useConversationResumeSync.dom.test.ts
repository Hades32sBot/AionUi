/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addEventListener } from '@/renderer/utils/emitter';

const mocks = vi.hoisted(() => ({
  getConversation: vi.fn(),
  disposeReconnect: vi.fn(),
  reconnectHandler: {
    current: undefined as (() => void) | undefined,
  },
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    realtime: {
      reconnected: {
        on: (handler: () => void) => {
          mocks.reconnectHandler.current = handler;
          return mocks.disposeReconnect;
        },
      },
    },
  },
}));

vi.mock('@/renderer/pages/conversation/utils/conversationCache', () => ({
  getConversationOrNull: mocks.getConversation,
}));

import { useConversationResumeSync } from '@/renderer/pages/conversation/runtime/useConversationRuntimeView';

const flushPromises = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('useConversationResumeSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.reconnectHandler.current = undefined;
    mocks.getConversation.mockResolvedValue({ runtime: undefined } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refreshes runtime state and notifies the active conversation when the page becomes visible', async () => {
    const resumed: string[] = [];
    const disposeListener = addEventListener('conversation.resumeSync', (conversation_id) => {
      resumed.push(conversation_id);
    });

    renderHook(() => useConversationResumeSync('conversation-1'));
    expect(mocks.getConversation).not.toHaveBeenCalled();

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flushPromises();

    expect(mocks.getConversation).toHaveBeenCalledWith('conversation-1');
    expect(resumed).toEqual(['conversation-1']);
    disposeListener();
  });

  it('throttles repeated resume signals without dropping a later reconnect', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    renderHook(() => useConversationResumeSync('conversation-1'));

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flushPromises();
    expect(mocks.getConversation).toHaveBeenCalledTimes(1);

    nowSpy.mockReturnValue(11_000);
    act(() => {
      mocks.reconnectHandler.current?.();
    });
    await flushPromises();

    expect(mocks.getConversation).toHaveBeenCalledTimes(2);
  });

  it('still notifies message listeners when runtime refresh fails', async () => {
    const resumed: string[] = [];
    const disposeListener = addEventListener('conversation.resumeSync', (conversation_id) => {
      resumed.push(conversation_id);
    });
    mocks.getConversation.mockRejectedValueOnce(new Error('network offline'));

    renderHook(() => useConversationResumeSync('conversation-1'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flushPromises();

    expect(resumed).toEqual(['conversation-1']);
    disposeListener();
  });
});
