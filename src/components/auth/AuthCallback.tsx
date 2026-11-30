import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { clearAuthReturnLocation } from '../../services/authSession';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export const AuthCallback: React.FC<{ failed?: boolean }> = ({ failed = false }) => {
  const navigate = useNavigate();
  const { completeOAuth } = useAuth();
  const [exchangeFailed, setExchangeFailed] = useState(false);

  useEffect(() => {
    clearAuthReturnLocation();
    if (failed) return;
    let active = true;
    void completeOAuth().then(
      destination => { if (active) navigate(destination, { replace: true }); },
      () => { if (active) setExchangeFailed(true); },
    );
    return () => { active = false; };
  }, [completeOAuth, failed, navigate]);

  const showError = failed || exchangeFailed;
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">
            {showError ? 'Authentication Failed' : 'Completing Authentication...'}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          {showError ? (
            <>
              <p role="alert" className="text-red-600">GitHub authentication failed. Please try again.</p>
              <Button onClick={() => navigate('/login', { replace: true })}>Try Again</Button>
            </>
          ) : (
            <p role="status" className="text-gray-600">Checking your account status...</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
