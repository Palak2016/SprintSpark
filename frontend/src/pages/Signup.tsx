
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Logo } from '../components/common/Logo';
import { AuthShowcase } from '../components/common/AuthShowcase';
import { TechStackPicker } from '../components/common/TechStackPicker';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { InvitationPreview } from '../types';
import { homePath } from '../utils/workspace';
import { SignupRole, buildSignupDetails } from '../utils/signup';
import { prepareProfilePhoto, profilePhotoStorageKey } from '../utils/profilePhoto';
import { IconAlertCircle, IconArrowLeft, IconArrowRight, IconBriefcaseBusiness, IconBuilding2, IconCheckCircle2, IconEye, IconEyeOff, IconLockKeyhole, IconMail, IconShieldCheck, IconUserRound } from '../icons';

/**
 * Three separate signup paths:
 *  - ADMIN:    create a NEW company and become its Company Admin.
 *  - MANAGER:  join an existing company (signup code or invitation).
 *  - EMPLOYEE: join an existing company (signup code or invitation).
 * The backend enforces the same rules; this form only guides the user.
 */

export const Signup: React.FC = () => {
  const navigate = useNavigate();
  const { signup } = useAuth();
  const reduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const [invite, setInvite] = useState<InvitationPreview | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [profilePhotoError, setProfilePhotoError] = useState<string | null>(null);
  const [isPreparingPhoto, setIsPreparingPhoto] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isOpeningCamera, setIsOpeningCamera] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyCode, setCompanyCode] = useState('');
  const [designation, setDesignation] = useState('');
  const [techStack, setTechStack] = useState<string[]>([]);
  const [techStackOptions, setTechStackOptions] = useState<string[]>([]);
  const [techStackOptionsLoading, setTechStackOptionsLoading] = useState(true);
  const [techStackOptionsError, setTechStackOptionsError] = useState<string | null>(null);
  const [alsoManager, setAlsoManager] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // /signup?type=admin opens the "Create a company" path directly.
  const [role, setRole] = useState<SignupRole>(() =>
    searchParams.get('type') === 'admin' ? 'ADMIN' : 'EMPLOYEE'
  );
  const [otpCode, setOtpCode] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const uploadPhotoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRequestIdRef = useRef(0);

  useEffect(() => {
    if (!isCameraOpen) return;
    const video = videoRef.current;
    const stream = cameraStreamRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    void video.play().catch((error: unknown) => {
      console.error('Could not start the camera preview:', error);
      setProfilePhotoError('Could not start the camera preview. Try uploading a photo instead.');
    });

    return () => {
      video.srcObject = null;
    };
  }, [isCameraOpen]);

  useEffect(() => () => {
    cameraRequestIdRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    let active = true;
    api.getTechStackOptions()
      .then((options) => {
        if (active) setTechStackOptions(options);
      })
      .catch((error: unknown) => {
        console.error('Could not load technology options:', error);
        if (active) setTechStackOptionsError('Technology options could not be loaded. Refresh and try again.');
      })
      .finally(() => {
        if (active) setTechStackOptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  // Invitation links (/signup?invite=...) pre-fill the email and role. The
  // backend re-validates the token, email and role at signup.
  useEffect(() => {
    if (!inviteToken) return;
    let active = true;
    api.previewInvitation(inviteToken)
      .then((preview) => {
        if (!active) return;
        setInvite(preview);
        setEmail(preview.email);
        setRole(preview.intended_role);
      })
      .catch((err: unknown) => {
        if (active) {
          setInviteError(
            err instanceof Error ? err.message : 'This invitation is invalid or has expired.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [inviteToken]);

  const isInvited = Boolean(invite && inviteToken);
  const isCreatingCompany = !isInvited && role === 'ADMIN';

  const handleProfilePhotoChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    setProfilePhotoError(null);
    setIsPreparingPhoto(true);

    try {
      setProfilePhoto(await prepareProfilePhoto(file));
    } catch (error) {
      setProfilePhotoError(
        error instanceof Error
          ? error.message
          : 'Could not prepare this photo.',
      );
    } finally {
      setIsPreparingPhoto(false);
    }
  };

  const clearProfilePhoto = () => {
    setProfilePhoto(null);
    setProfilePhotoError(null);
    if (uploadPhotoRef.current) uploadPhotoRef.current.value = '';
  };

  const stopCamera = () => {
    cameraRequestIdRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setIsOpeningCamera(false);
    setCameraReady(false);
    setIsCameraOpen(false);
  };

  const startCamera = async () => {
    setProfilePhotoError(null);
    setIsOpeningCamera(true);

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setProfilePhotoError('Camera access is not available here. Upload a photo instead.');
      setIsOpeningCamera(false);
      return;
    }

    const requestId = ++cameraRequestIdRef.current;
    let timeoutId: number | undefined;

    try {
      const cameraRequest = navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      });
      void cameraRequest.then(
        (stream) => {
          if (requestId !== cameraRequestIdRef.current) {
            stream.getTracks().forEach((track) => track.stop());
          }
        },
        () => undefined,
      );
      const cameraTimeout = new Promise<MediaStream>((_, reject) => {
        timeoutId = window.setTimeout(
          () => reject(new DOMException('Camera access request timed out.', 'TimeoutError')),
          15000,
        );
      });
      const stream = await Promise.race([cameraRequest, cameraTimeout]);
      if (requestId !== cameraRequestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setIsCameraOpen(true);
    } catch (error) {
      if (requestId !== cameraRequestIdRef.current) return;
      console.error('Could not access the camera:', error);
      const cameraError = error instanceof DOMException ? error.name : '';
      if (cameraError === 'TimeoutError') {
        cameraRequestIdRef.current += 1;
        setProfilePhotoError(
          'Camera access took too long. Allow camera access in your browser, or upload a photo.',
        );
        setIsOpeningCamera(false);
        return;
      }
      setProfilePhotoError(
        cameraError === 'NotAllowedError'
          ? 'Camera permission is blocked. Allow camera access in your browser, or upload a photo.'
          : cameraError === 'NotFoundError'
            ? 'No camera was found. Upload a photo instead.'
            : 'Could not open the camera. Check browser permissions or upload a photo.',
      );
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (requestId === cameraRequestIdRef.current) setIsOpeningCamera(false);
    }
  };

  const captureProfilePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setProfilePhotoError('Wait for the camera preview before taking a photo.');
      return;
    }

    const scale = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d');

    if (!context) {
      setProfilePhotoError('Your browser could not capture this photo.');
      return;
    }

    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      setProfilePhoto(canvas.toDataURL('image/jpeg', 0.82));
      setProfilePhotoError(null);
      stopCamera();
    } catch (error) {
      console.error('Could not capture the profile photo:', error);
      setProfilePhotoError('Could not capture the photo. Try uploading an image instead.');
    }
  };

  const companySignupDetails = buildSignupDetails({
    role,
    inviteToken: isInvited ? inviteToken : null,
    companyName,
    companyCode,
    designation,
    alsoManager,
  });

  // Mirrors the backend: "98765 43210" or "+91-98765-43210" -> "+919876543210".
  // Returns '' when empty and null when the number can't be valid.
  const normalizePhone = (value: string): string | null => {
    let cleaned = value.replace(/[\s\-().]/g, '');
    if (!cleaned) return '';
    if (cleaned.startsWith('00')) cleaned = `+${cleaned.slice(2)}`;
    if (/^0?[6-9]\d{9}$/.test(cleaned)) cleaned = `+91${cleaned.slice(-10)}`;
    return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : null;
  };

  const handleProfileContinue = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (isPreparingPhoto) {
      setProfilePhotoError('Wait for your photo to finish preparing.');
      return;
    }
    if (techStack.length === 0) {
      setErrorMessage('Select or enter at least one technology you work with.');
      return;
    }

    if (isCreatingCompany && !companyName.trim()) {
      setErrorMessage('Company name is required to create a company.');
      return;
    }
    if (role === 'MANAGER' && !designation.trim()) {
      setErrorMessage('Designation is required for manager signup.');
      return;
    }
    if (!isInvited && !isCreatingCompany && !companyCode.trim()) {
      setErrorMessage('Enter the company code to join a company.');
      return;
    }

    stopCamera();
    setStep(2);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isPreparingPhoto) {
      setProfilePhotoError('Wait for your photo to finish preparing.');
      return;
    }

    if (normalizePhone(phoneNumber) === null) {
      setErrorMessage(
        'Enter a valid phone number with country code, for example +91 98765 43210, or leave it empty.'
      );
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (!agreeTerms) {
      setErrorMessage(
        'You must agree to the Terms of Service and Privacy Policy.'
      );
      return;
    }

    if (isCreatingCompany && !companyName.trim()) {
      setErrorMessage('Company name is required to create a company.');
      return;
    }
    if (role === 'MANAGER' && !designation.trim()) {
      setErrorMessage('Designation is required for manager signup.');
      return;
    }
    if (!isInvited && !isCreatingCompany && !companyCode.trim()) {
      setErrorMessage('Enter the company code to join a company.');
      return;
    }

    setIsSubmitting(true);

    try {
      await api.sendSignupOtp(
        email.trim(),
        role,
        companySignupDetails
      );

      setStep(3);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not send the verification code.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await api.sendSignupOtp(
        email.trim(),
        role,
        companySignupDetails
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not resend the verification code.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyAndCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!/^\d{6}$/.test(otpCode)) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }
    if (techStack.length === 0) {
      setErrorMessage('Select at least one technology you work with.');
      setStep(1);
      return;
    }

    if (normalizePhone(phoneNumber) === null) {
      setErrorMessage(
        'The phone number is not valid. Click "Edit details" and use the format +91 98765 43210, or leave it empty.'
      );
      return;
    }

    setIsSubmitting(true);

    let localPhotoKey: string | null = null;
    let previousPhoto: string | null = null;
    let photoSaved = false;

    try {
      if (profilePhoto) {
        localPhotoKey = profilePhotoStorageKey(email);
        try {
          previousPhoto = localStorage.getItem(localPhotoKey);
          localStorage.setItem(localPhotoKey, profilePhoto);
          photoSaved = true;
        } catch (storageError) {
          console.error('Could not save profile photo in this browser:', storageError);
          throw new Error(
            'Could not save your photo in this browser. Remove it or choose a smaller photo.',
          );
        }
      }

      const createdUser = await signup({
        full_name: fullName.trim(),
        email: email.trim(),
        skills: techStack,
        ...(normalizePhone(phoneNumber)
          ? { phone_number: normalizePhone(phoneNumber) as string }
          : {}),
        password,
        role,
        otp_code: otpCode,
        ...companySignupDetails,
      });

      // People who joined with a company code wait for their Company
      // Admin's approval before they can use their workspace.
      // Company creators are its Company Admin and land in the Admin console;
      // everyone else goes to their workspace or waits for approval.
      navigate(homePath(createdUser), { replace: true });
    } catch (err) {
      if (photoSaved && localPhotoKey) {
        try {
          if (previousPhoto) {
            localStorage.setItem(localPhotoKey, previousPhoto);
          } else {
            localStorage.removeItem(localPhotoKey);
          }
        } catch (storageError) {
          console.error('Could not restore the previous local profile photo:', storageError);
        }
      }

      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to create account.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputClass = 'ui-input h-11 px-3.5';

  const labelClass = 'ui-label mb-1.5';

  const roleOptions = [
    {
      value: 'ADMIN' as const,
      label: 'Create a company',
      description: 'New company. You become its Company Admin.',
      Icon: IconBuilding2,
    },
    {
      value: 'MANAGER' as const,
      label: 'Manager',
      description: 'Join your company to run projects.',
      Icon: IconBriefcaseBusiness,
    },
    {
      value: 'EMPLOYEE' as const,
      label: 'Employee',
      description: 'Join your company for your daily work.',
      Icon: IconUserRound,
    },
  ];

  return (
    <div className="flex min-h-screen items-start justify-center bg-[var(--ui-canvas)] px-4 py-8 text-[var(--ui-text)] sm:px-6 lg:items-center lg:py-8">
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto grid w-full max-w-350 items-start gap-6 lg:min-h-185 lg:grid-cols-2 lg:items-stretch"
      >
        <AuthShowcase mode="signup" />

        <section className="mx-auto w-full max-w-3xl lg:flex lg:h-full lg:flex-col">
          <div className="mb-6 text-center lg:hidden">
            <Link
              to="/"
              aria-label="WorkPilot AI home"
              className="mb-4 inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)]"
            >
              <Logo size="md" />
            </Link>

            <h1 className="text-2xl font-medium tracking-tight text-[var(--ui-text)] sm:text-3xl">
              Create your account
            </h1>

            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[var(--ui-muted)]">
              {step === 1
                ? 'Start with your profile and workspace details'
                : step === 2
                  ? 'Choose your sign-in details and confirm your email'
                  : 'Enter the one-time code to finish creating your account'}
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] shadow-[var(--shadow-card)] lg:flex-1">
            <div className="p-5 sm:p-6">
              <div className="mb-5 flex items-end justify-between gap-4 border-b border-[var(--ui-border)] pb-4" aria-label={`Signup step ${step} of 3`}>
                <div className="min-w-0">
                  <p className="font-mono text-xs font-medium text-[var(--ui-accent)]">
                    {step === 1 ? 'Your profile' : step === 2 ? 'Account security' : 'Email verification'}
                  </p>
                  <h1 className="mt-1 hidden text-2xl font-medium tracking-tight text-[var(--ui-text)] lg:block">
                    {step === 1
                      ? 'Create your account'
                      : step === 2
                        ? 'Secure your account'
                        : 'Verify your email'}
                  </h1>
                  <p className="mt-1 hidden text-xs text-[var(--ui-muted)] lg:block">
                    {step === 1
                      ? 'Set up your WorkPilot profile'
                      : step === 2
                        ? 'Choose credentials and confirm your contact details'
                        : `Enter the code sent to ${email}`}
                  </p>
                </div>

                <div className="w-28 shrink-0">
                  <p className="mb-2 text-right font-mono text-xs tabular-nums text-[var(--ui-subtle)]">
                    Step {step} of 3
                  </p>
                  <div className="flex gap-1.5">
                    {[1, 2, 3].map((stepNumber) => (
                      <div
                        key={stepNumber}
                        className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                          stepNumber <= step
                            ? 'bg-[var(--ui-accent-strong)]'
                            : 'bg-[var(--ui-border-strong)]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] p-3.5 text-sm text-[var(--ui-danger)]"
                >
                  <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{errorMessage}</span>
                </div>
              )}

              {inviteError && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-xl border border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] p-3.5 text-sm text-[var(--ui-danger)]"
                >
                  <IconAlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{inviteError}</span>
                </div>
              )}
              {isInvited && invite && (
                <div className="mb-5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-3.5 text-sm text-[var(--ui-muted)]">
                  You&apos;re joining <strong className="font-medium text-[var(--ui-text)]">{invite.company_name}</strong> as{' '}
                  {invite.intended_role === 'MANAGER' ? 'a manager' : 'an employee'} by invitation.
                </div>
              )}

              {step < 3 ? (
                <form
                  onSubmit={step === 1 ? handleProfileContinue : handleSendOtp}
                  className="space-y-4"
                >
                  {step === 1 ? (
                    <>
                      <fieldset>
                        <legend className="mb-2.5 text-xs font-medium text-[var(--ui-muted)]">
                          How are you joining?
                        </legend>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          {roleOptions.map(({ value, label, description, Icon }) => {
                            const selected = role === value;

                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                disabled={isInvited && !selected}
                                onClick={() => {
                                  setRole(value);
                                  setErrorMessage(null);
                                }}
                                className={`group relative rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)] ${
                                  selected
                                    ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]'
                                    : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface-raised)] hover:border-[var(--ui-subtle)]'
                                }`}
                              >
                                <div className="mb-2.5 flex items-center justify-between">
                                  <span
                                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                                      selected
                                        ? 'border-[var(--ui-accent-border)] bg-[var(--ui-surface)] text-[var(--ui-accent)]'
                                        : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)]'
                                    }`}
                                  >
                                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                                  </span>

                                  <span
                                    className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                                      selected
                                        ? 'border-[var(--ui-accent-strong)] bg-[var(--ui-accent-strong)] text-white'
                                        : 'border-[var(--ui-border-strong)] text-transparent'
                                    }`}
                                  >
                                    {selected && <IconCheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />}
                                  </span>
                                </div>

                                <span className="block text-xs font-medium text-[var(--ui-text)]">
                                  {label}
                                </span>

                                <span className="mt-1 block text-xs leading-4 text-[var(--ui-muted)]">
                                  {description}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      {role === 'ADMIN' && !isInvited && (
                        <motion.div
                          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-4"
                        >
                          <div className="flex items-start gap-2.5 text-xs leading-5 text-[var(--ui-muted)]">
                            <IconBuilding2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ui-accent)]" strokeWidth={1.75} />
                            <span>
                              This creates a <strong className="font-medium text-[var(--ui-text)]">new company</strong> and
                              makes you its <strong className="font-medium text-[var(--ui-text)]">Company Admin</strong>: you
                              approve members, send invitations and manage access from the Admin
                              console. To join a company that already uses WorkPilot, choose
                              Manager or Employee instead.
                            </span>
                          </div>

                          <div>
                            <label htmlFor="companyName" className={labelClass}>
                              Company name *
                            </label>
                            <input
                              id="companyName"
                              type="text"
                              required
                              autoComplete="organization"
                              placeholder="Your company"
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label htmlFor="designation" className={labelClass}>
                              Your designation{' '}
                              <span className="font-normal text-[var(--ui-subtle)]">(optional)</span>
                            </label>
                            <input
                              id="designation"
                              type="text"
                              autoComplete="organization-title"
                              placeholder="Founder, HR Head, ..."
                              value={designation}
                              onChange={(e) => setDesignation(e.target.value)}
                              className={inputClass}
                            />
                          </div>

                          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 text-xs leading-5 text-[var(--ui-muted)]">
                            <input
                              type="checkbox"
                              checked={alsoManager}
                              onChange={(e) => setAlsoManager(e.target.checked)}
                              className="mt-0.5 h-4 w-4 accent-[var(--ui-accent-strong)]"
                            />
                            <span>
                              <span className="block font-medium text-[var(--ui-text)]">I will also manage projects</span>
                              Adds Manager access so you can switch between the Admin console
                              and the Manager workspace. You can change this later in Members.
                            </span>
                          </label>
                        </motion.div>
                      )}

                      {role === 'MANAGER' && (
                        <motion.div
                          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-4 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-4"
                        >
                          <div className="flex items-center gap-2 text-xs font-medium text-[var(--ui-text)]">
                            <IconBriefcaseBusiness className="h-4 w-4 text-[var(--ui-accent)]" strokeWidth={1.75} />
                            Join your company as a manager
                          </div>

                          {!isInvited && (
                            <div>
                              <label htmlFor="companyCode" className={labelClass}>
                                Company signup code *
                              </label>
                              <input
                                id="companyCode"
                                type="text"
                                required
                                autoComplete="off"
                                placeholder="Enter your company code"
                                value={companyCode}
                                onChange={(e) => setCompanyCode(e.target.value)}
                                className={inputClass}
                              />
                              <p className="mt-1.5 text-xs text-[var(--ui-subtle)]">
                                Ask your Company Admin for the code, or use the invitation link
                                they sent you. Accounts that join with a code wait for approval.
                              </p>
                            </div>
                          )}

                          <div>
                            <label htmlFor="designation" className={labelClass}>
                              Designation *
                            </label>
                            <input
                              id="designation"
                              type="text"
                              required
                              autoComplete="organization-title"
                              placeholder="Engineering Team Lead"
                              value={designation}
                              onChange={(e) => setDesignation(e.target.value)}
                              className={inputClass}
                            />
                          </div>
                        </motion.div>
                      )}

                      <div className={role === 'EMPLOYEE' && !isInvited ? 'grid gap-3 sm:grid-cols-2' : 'space-y-4'}>
                        {role === 'EMPLOYEE' && !isInvited && (
                          <div>
                            <label htmlFor="companyCode" className={labelClass}>
                              Company signup code *
                            </label>
                            <input
                              id="companyCode"
                              type="text"
                              required
                              autoComplete="off"
                              placeholder="Enter your company code"
                              value={companyCode}
                              onChange={(e) => setCompanyCode(e.target.value)}
                              className={inputClass}
                            />
                            <p className="mt-1.5 text-xs text-[var(--ui-subtle)]">
                              Ask your Company Admin for the code, or use the invitation link they sent.
                            </p>
                          </div>
                        )}

                        <div>
                          <label htmlFor="fullName" className={labelClass}>
                            Full name *
                          </label>
                          <input
                            id="fullName"
                            type="text"
                            required
                            autoComplete="name"
                            placeholder="Enter your full name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <fieldset className="space-y-2.5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-4">
                        <legend className="px-1 text-xs font-medium text-[var(--ui-text)]">
                          Your technology stack *
                        </legend>
                        <p className="text-xs leading-5 text-[var(--ui-muted)]">
                          Choose technologies from the catalog or add your own custom tools. WorkPilot uses these selections to match you with relevant project tasks.
                        </p>
                        <TechStackPicker
                          idPrefix="signup-tech-stack"
                          options={techStackOptions}
                          selected={techStack}
                          onChange={setTechStack}
                        />
                        {techStackOptionsLoading && (
                          <p role="status" className="text-xs text-[var(--ui-muted)]">
                            Loading catalog suggestions… You can type and add custom technologies right away.
                          </p>
                        )}
                        {!techStackOptionsLoading && techStackOptionsError && (
                          <p role="status" className="text-xs text-[var(--ui-muted)]">
                            Catalog suggestions are unavailable right now. You can still enter custom technologies above.
                          </p>
                        )}
                        {techStack.length === 0 && (
                          <div
                            role="status"
                            className="flex items-center gap-2 rounded-lg border border-[var(--ui-warning-border)] bg-[var(--ui-warning-bg)] px-3 py-2 text-xs font-medium text-[var(--ui-warning)]"
                          >
                            <IconAlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>Select or add at least one technology to continue.</span>
                          </div>
                        )}
                      </fieldset>

                      {/* Optional profile photo; saved locally because signup remains backend-free. */}
                      <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-3.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-muted)]">
                            {profilePhoto ? (
                              <img
                                src={profilePhoto}
                                alt="Profile photo preview"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <IconUserRound aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-[var(--ui-text)]">
                              Profile photo <span className="font-normal text-[var(--ui-subtle)]">(optional)</span>
                            </p>
                            <p id="profile-photo-help" className="mt-0.5 text-xs text-[var(--ui-subtle)]">
                              Local to this browser. Not uploaded.
                            </p>
                          </div>

                          <input
                            ref={uploadPhotoRef}
                            id="profilePhotoUpload"
                            type="file"
                            accept="image/*"
                            aria-describedby="profile-photo-help"
                            className="hidden"
                            onChange={handleProfilePhotoChange}
                          />
                          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                            <button
                              type="button"
                              onClick={() => uploadPhotoRef.current?.click()}
                              disabled={isPreparingPhoto}
                              className="ui-btn-secondary h-8 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Upload photo
                            </button>

                            <button
                              type="button"
                              onClick={isCameraOpen ? stopCamera : startCamera}
                              disabled={isPreparingPhoto || isOpeningCamera}
                              className="ui-btn-secondary h-8 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isOpeningCamera
                                ? 'Waiting for camera...'
                                : isCameraOpen
                                  ? 'Close camera'
                                  : 'Open camera'}
                            </button>

                            {profilePhoto && (
                              <button
                                type="button"
                                onClick={clearProfilePhoto}
                                className="ui-btn-ghost h-8 px-2.5 text-xs"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>

                        {isCameraOpen && (
                          <div className="mt-4 max-w-sm overflow-hidden rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-2">
                            <video
                              ref={videoRef}
                              autoPlay
                              muted
                              playsInline
                              onLoadedMetadata={() => setCameraReady(true)}
                              aria-label="Live camera preview"
                              className="aspect-video w-full rounded-lg bg-black object-cover"
                            />
                            <div className="mt-2 flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={stopCamera}
                                className="ui-btn-ghost h-8 px-3 text-xs"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={captureProfilePhoto}
                                disabled={!cameraReady}
                                className="ui-btn-primary h-8 px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Capture photo
                              </button>
                            </div>
                          </div>
                        )}

                        {isOpeningCamera && (
                          <p className="mt-2 text-xs text-[var(--ui-muted)]" role="status">
                            Allow camera access in your browser when prompted.
                          </p>
                        )}

                        {isPreparingPhoto && (
                          <p className="mt-2 text-xs text-[var(--ui-muted)]" role="status">
                            Preparing photo...
                          </p>
                        )}
                        {profilePhotoError && (
                          <p className="mt-2 text-xs text-[var(--ui-danger)]" role="alert">
                            {profilePhotoError}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <label htmlFor="email" className={labelClass}>
                            {role === 'EMPLOYEE'
                              ? 'Email address *'
                              : 'Official work email *'}
                          </label>

                          <div className="relative">
                            <IconMail
                              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-subtle)]"
                              strokeWidth={1.75}
                            />

                            <input
                              id="email"
                              type="email"
                              required
                              autoComplete="email"
                              placeholder={
                                role === 'EMPLOYEE'
                                  ? 'name@example.com'
                                  : 'name@company.com'
                              }
                              value={email}
                              readOnly={isInvited}
                              onChange={(e) => setEmail(e.target.value)}
                              className={`${inputClass} pl-10`}
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="phoneNumber" className={labelClass}>
                            Phone number{' '}
                            <span className="font-normal text-[var(--ui-subtle)]">
                              (optional)
                            </span>
                          </label>

                          <input
                            id="phoneNumber"
                            type="tel"
                            autoComplete="tel"
                            placeholder="+91 98765 43210"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            className={inputClass}
                          />

                          <p className="mt-1.5 text-xs leading-5 text-[var(--ui-subtle)]">
                            Your account will be activated after email verification.
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <label htmlFor="password" className={labelClass}>
                            Password *
                          </label>

                          <div className="relative">
                            <IconLockKeyhole
                              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-subtle)]"
                              strokeWidth={1.75}
                            />

                            <input
                              id="password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="At least 8 characters"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className={`${inputClass} pl-10 pr-12`}
                            />

                            <button
                              type="button"
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              title={showPassword ? 'Hide password' : 'Show password'}
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--ui-subtle)] transition-colors hover:text-[var(--ui-text)] focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"
                            >
                              {showPassword ? (
                                <IconEyeOff className="h-4 w-4" strokeWidth={1.75} />
                              ) : (
                                <IconEye className="h-4 w-4" strokeWidth={1.75} />
                              )}
                            </button>
                          </div>

                          <p className="mt-1.5 text-xs text-[var(--ui-subtle)]">
                            Use at least 8 characters.
                          </p>
                        </div>

                        <div>
                          <label htmlFor="confirmPassword" className={labelClass}>
                            Confirm password *
                          </label>

                          <input
                            id="confirmPassword"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder="Re-enter your password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className={inputClass}
                          />

                          {confirmPassword.length > 0 && (
                            <p
                              className={`mt-1.5 text-xs ${
                                password === confirmPassword
                                  ? 'text-[var(--ui-success)]'
                                  : 'text-[var(--ui-danger)]'
                              }`}
                            >
                              {password === confirmPassword
                                ? 'Passwords match'
                                : 'Passwords do not match'}
                            </p>
                          )}
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-3.5 text-xs leading-5 text-[var(--ui-muted)]">
                        <input
                          type="checkbox"
                          checked={agreeTerms}
                          onChange={(e) => setAgreeTerms(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--ui-accent-strong)]"
                        />

                        <span>
                          I agree to the{' '}
                          <Link
                            to="/terms"
                            className="font-medium text-[var(--ui-text)] hover:underline"
                          >
                            Terms of Service
                          </Link>{' '}
                          and acknowledge the Responsible AI and transparent
                          operations policy.
                        </span>
                      </label>
                    </>
                  )}

                  <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
                    {step === 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setStep(1);
                          setErrorMessage(null);
                        }}
                        className="ui-btn-secondary h-11 px-4"
                      >
                        Back to profile
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting || isPreparingPhoto}
                      className="ui-btn-primary h-11 flex-1 px-4 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>
                        {isPreparingPhoto
                          ? 'Preparing photo...'
                          : isSubmitting
                            ? 'Sending verification code...'
                            : step === 1
                              ? 'Continue to account security'
                              : 'Send verification code'}
                      </span>

                      <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyAndCreate} className="space-y-5">
                  <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-5 text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-accent)]">
                      <IconMail className="h-5 w-5" strokeWidth={1.75} />
                    </div>

                    <h2 className="text-base font-medium text-[var(--ui-text)]">
                      Check your inbox
                    </h2>

                    <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-[var(--ui-muted)]">
                      Enter the 6-digit verification code sent to
                    </p>

                    <p className="mt-1 break-all text-sm font-medium text-[var(--ui-text)]">
                      {email}
                    </p>

                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-xs text-[var(--ui-muted)]">
                      <IconShieldCheck className="h-3.5 w-3.5 text-[var(--ui-accent)]" strokeWidth={1.75} />
                      Email verification
                    </div>
                  </div>

                  <div>
                    <label htmlFor="otpCode" className={labelClass}>
                      Verification code *
                    </label>

                    <input
                      id="otpCode"
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      placeholder="000000"
                      value={otpCode}
                      onChange={(e) =>
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      className={`${inputClass} h-14 text-center font-mono text-2xl font-medium tracking-[0.45em] tabular-nums`}
                    />

                    <p className="mt-1.5 text-xs text-[var(--ui-subtle)]">
                      Enter all six digits from the email.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || otpCode.length !== 6}
                    className="ui-btn-primary h-11 w-full px-4 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>
                      {isSubmitting
                        ? 'Verifying your account...'
                        : 'Verify & Create Account'}
                    </span>

                    <IconArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </button>

                  <div className="flex items-center justify-between gap-3 border-t border-[var(--ui-border)] pt-4 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(2);
                        setOtpCode('');
                        setErrorMessage(null);
                      }}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1.5 rounded-lg py-1.5 text-[var(--ui-muted)] transition-colors hover:text-[var(--ui-text)] disabled:opacity-50"
                    >
                      <IconArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Edit details
                    </button>

                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={isSubmitting}
                      className="rounded-lg py-1.5 font-medium text-[var(--ui-accent)] transition-colors hover:underline disabled:opacity-50"
                    >
                      {isSubmitting ? 'Please wait...' : 'Resend code'}
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-6 border-t border-[var(--ui-border)] pt-4 text-center text-xs text-[var(--ui-muted)]">
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="font-medium text-[var(--ui-accent)] transition-colors hover:underline"
                >
                  Sign in
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[var(--ui-border)] pt-4 text-xs text-[var(--ui-subtle)]">
                <span className="inline-flex items-center gap-1.5">
                  <IconShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Secure account verification
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <IconLockKeyhole className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Role-aware workspace access
                </span>
              </div>
            </div>
          </div>
        </section>
      </motion.div>
    </div>
  );
};

export default Signup;
