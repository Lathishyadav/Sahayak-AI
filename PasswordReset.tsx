import React, { useState } from 'react';
import { getSupabaseClient } from './supabase.ts';
import { SparklesIcon } from './icons.tsx';

interface PasswordResetProps {
  onComplete: () => void;
}

const PasswordReset: React.FC<PasswordResetProps> = ({ onComplete }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleUpdatePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Your password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const { error: updateError } = await getSupabaseClient().auth.updateUser({ password });
      if (updateError) throw updateError;
      onComplete();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update your password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col justify-center items-center p-4">
      <div className="max-w-md w-full mx-auto">
        <div className="flex justify-center items-center mb-6">
          <SparklesIcon className="h-10 w-10 text-blue-400" />
          <h1 className="text-4xl font-bold text-white ml-3">SahayakAI</h1>
        </div>
        <div className="bg-gray-800 p-8 rounded-xl shadow-2xl">
          <h2 className="text-2xl font-bold text-center text-white mb-6">Choose a new password</h2>
          {error && <p className="bg-red-900/50 text-red-300 p-3 rounded-md mb-4 text-sm" role="alert">{error}</p>}
          <form onSubmit={handleUpdatePassword} className="space-y-5">
            <div>
              <label htmlFor="new-password" className="text-sm font-medium text-gray-300 block mb-2">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="w-full p-3 bg-gray-900 border border-gray-700 rounded-md text-gray-200"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="text-sm font-medium text-gray-300 block mb-2">
                Confirm new password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                className="w-full p-3 bg-gray-900 border border-gray-700 rounded-md text-gray-200"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 px-4 rounded-full text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600"
            >
              {isLoading ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default PasswordReset;
