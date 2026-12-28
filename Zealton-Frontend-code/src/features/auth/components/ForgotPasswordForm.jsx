import React from 'react'
import { ArrowLeftOutlined, InfoCircleOutlined } from '@ant-design/icons'
import { Link } from 'react-router-dom'

export default function ForgotPasswordForm() {
  return (
    <div className="w-full max-w-md bg-transparent px-4">
      <div className="mb-4">
        <Link
          to="/login"
          className="inline-flex items-center text-slate-500 dark:text-slate-300 dark:hover:text-brand-purple hover:text-brand-purple text-xs font-semibold transition-colors duration-200 mb-3"
        >
          <ArrowLeftOutlined className="mr-2" /> Back to Sign In
        </Link>
        <h3 className="text-xl font-extrabold text-slate-800 dark:text-white tracking-tight">Reset Password</h3>
      </div>

      <div className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 flex items-start gap-3">
        <InfoCircleOutlined className="text-brand-purple text-base mt-0.5 shrink-0" />
        <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed m-0">
          Online password reset is not available. Please contact your clinic administrator or support to reset your password.
        </p>
      </div>
    </div>
  )
}
