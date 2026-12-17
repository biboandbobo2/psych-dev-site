import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuestionMediaUploader } from './QuestionMediaUploader';

vi.mock('../../../utils/mediaUpload', () => ({
  uploadQuestionImage: vi.fn(), uploadQuestionAudio: vi.fn(), deleteMediaFile: vi.fn(),
  validateYouTubeUrl: vi.fn(), getYouTubeEmbedUrl: vi.fn(),
}));

describe('вложения вопроса', () => {
  it('убирает только ссылки на существующие файлы', async () => {
    const onImageChange = vi.fn();
    const onAudioChange = vi.fn();
    const { deleteMediaFile } = await import('../../../utils/mediaUpload');
    render(<QuestionMediaUploader testId="test" questionId="question" imageUrl="old-image" audioUrl="old-audio" onImageChange={onImageChange} onAudioChange={onAudioChange} onVideoChange={vi.fn()} />);
    const removeButtons = screen.getAllByTitle('Удалить');
    fireEvent.click(removeButtons[0]);
    fireEvent.click(removeButtons[1]);
    expect(onImageChange).toHaveBeenCalledWith(undefined);
    expect(onAudioChange).toHaveBeenCalledWith(undefined);
    expect(deleteMediaFile).not.toHaveBeenCalled();
  });
});
