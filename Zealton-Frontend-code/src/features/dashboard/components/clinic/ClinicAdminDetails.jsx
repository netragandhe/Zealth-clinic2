import React, { useState, useEffect } from 'react'
import { Card, Form, Input, Button, Upload, TimePicker, Row, Col, Divider, Space, Spin } from 'antd'
import { ShopOutlined, UploadOutlined, PhoneOutlined, MailOutlined, GlobalOutlined, SaveOutlined } from '@ant-design/icons'
import { toast } from 'react-hot-toast'
import dayjs from 'dayjs'
import { getClinicDetails, updateClinicDetails } from '../../../calendar/api/clinicAdminApi'
import { useClinicStore } from '../../../../store/clinicStore'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

const DEFAULT_HOURS = DAYS.reduce((acc, day) => {
  acc[day] = { open: '09:00', close: '17:00' }
  return acc
}, {})

export default function ClinicAdminDetails() {
  const [form] = Form.useForm()
  const setClinicDetailsInStore = useClinicStore((state) => state.setClinicDetails)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [logoPreview, setLogoPreview] = useState(null)
  const [brandColor, setBrandColor] = useState('#8C4BFF')
  const [operatingHours, setOperatingHours] = useState(DEFAULT_HOURS)

  useEffect(() => {
    let isMounted = true
    const loadClinic = async () => {
      try {
        setLoading(true)
        const res = await getClinicDetails()
        if (res && res.success && res.data && isMounted) {
          const clinic = res.data
          const flags = (clinic.featureFlags && typeof clinic.featureFlags === 'object') ? clinic.featureFlags : {}
          setLogoPreview(clinic.logoUrl || null)
          const colorVal = flags.brandColor || '#8C4BFF'
          setBrandColor(colorVal)
          if (flags.operatingHours && typeof flags.operatingHours === 'object') {
            setOperatingHours({ ...DEFAULT_HOURS, ...flags.operatingHours })
          }
          form.setFieldsValue({
            clinicName: clinic.name || '',
            abn: flags.abn || '',
            address: clinic.address || flags.address || '',
            phone: clinic.phone || flags.phone || '',
            email: clinic.email || '',
            website: clinic.website || '',
            color: colorVal,
          })
          if (setClinicDetailsInStore) setClinicDetailsInStore(clinic)
        }
      } catch (err) {
        console.error('Failed to load clinic details:', err)
        toast.error('Failed to load clinic profile from database')
      } finally {
        if (isMounted) setLoading(false)
      }
    }
    loadClinic()
    return () => { isMounted = false }
  }, [form, setClinicDetailsInStore])

  const handleSave = async () => {
    try {
      const values = await form.validateFields()
      setSaving(true)
      const payload = {
        businessName: values.clinicName,
        abn: values.abn,
        address: values.address,
        phone: values.phone,
        businessEmail: values.email,
        website: values.website,
        logoUrl: logoPreview,
        brandColor: values.color || brandColor,
        operatingHours,
      }
      const res = await updateClinicDetails(payload)
      if (res && res.success) {
        toast.success('Clinic profile details saved to database!')
        if (res.data && setClinicDetailsInStore) {
          setClinicDetailsInStore(res.data)
        }
      } else {
        toast.error(res?.message || 'Failed to update clinic details')
      }
    } catch (err) {
      if (!err?.errorFields) {
        console.error('Error updating clinic details:', err)
        toast.error('Failed to save clinic profile details')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleLogoUpload = (file) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      setLogoPreview(e.target.result)
    }
    reader.readAsDataURL(file)
    return false
  }

  const clinicInitial = (Form.useWatch('clinicName', form) || 'C').charAt(0).toUpperCase()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-2">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 dark:text-white m-0 flex items-center gap-2">
            <ShopOutlined className="text-[#8C4BFF]" /> Clinic Profile & Details
          </h1>
          <p className="text-slate-400 text-xs mt-1 font-semibold">Manage your clinic's public identity, branding, and operating hours.</p>
        </div>
        <Button 
          type="primary" 
          icon={<SaveOutlined />} 
          loading={saving}
          onClick={handleSave}
          style={{ backgroundColor: '#8C4BFF', borderColor: '#8C4BFF' }}
          className="font-bold rounded-xl h-10 px-6 shadow-sm"
        >
          Save Changes
        </Button>
      </div>

      <Spin spinning={loading}>
        <Form form={form} layout="vertical" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Main Info */}
            <Card className="lg:col-span-2 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm dark:bg-slate-900" title={<span className="font-extrabold text-sm text-slate-700 dark:text-slate-200">General Information</span>}>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item label={<span className="text-xs font-bold text-slate-500">Clinic Name</span>} name="clinicName" rules={[{ required: true, message: 'Clinic name is required' }]}>
                    <Input className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold" placeholder="Enter clinic name" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={<span className="text-xs font-bold text-slate-500">ABN / Tax ID</span>} name="abn">
                    <Input className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold" placeholder="Enter ABN / Tax ID" />
                  </Form.Item>
                </Col>
              </Row>
              
              <Form.Item label={<span className="text-xs font-bold text-slate-500">Physical Address</span>} name="address">
                <Input.TextArea rows={2} className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 font-semibold" placeholder="Full address" />
              </Form.Item>

              <Divider className="my-4 dark:border-slate-800" />
              <h4 className="font-extrabold text-sm text-slate-700 dark:text-slate-200 mb-4">Contact Details</h4>
              
              <Row gutter={16}>
                <Col span={8}>
                  <Form.Item label={<span className="text-xs font-bold text-slate-500">Phone Number</span>} name="phone">
                    <Input prefix={<PhoneOutlined className="text-slate-400 mr-1" />} className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold" placeholder="Phone" />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label={<span className="text-xs font-bold text-slate-500">Support Email</span>} name="email">
                    <Input prefix={<MailOutlined className="text-slate-400 mr-1" />} className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold" placeholder="Email" />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label={<span className="text-xs font-bold text-slate-500">Website URL</span>} name="website">
                    <Input prefix={<GlobalOutlined className="text-slate-400 mr-1" />} className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold" placeholder="Website" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>

            {/* Branding & Logo */}
            <div className="space-y-6">
              <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm dark:bg-slate-900" title={<span className="font-extrabold text-sm text-slate-700 dark:text-slate-200">Branding</span>}>
                <div className="text-center">
                  <div className="w-24 h-24 rounded-2xl bg-slate-100 dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-700 mx-auto flex items-center justify-center mb-4 overflow-hidden">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Clinic Logo" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl font-black text-[#8C4BFF]">{clinicInitial}</span>
                    )}
                  </div>
                  <Upload showUploadList={false} beforeUpload={handleLogoUpload} accept="image/*">
                    <Button icon={<UploadOutlined />} className="rounded-lg font-semibold text-xs border-slate-200 dark:border-slate-700">
                      Upload New Logo
                    </Button>
                  </Upload>
                  <p className="text-[10px] text-slate-400 mt-2 font-semibold">Recommended size: 512x512px. Max 2MB.</p>
                </div>
                
                <Divider className="my-4 dark:border-slate-800" />
                
                <Form.Item label={<span className="text-xs font-bold text-slate-500">Brand Primary Color</span>} name="color" className="mb-0">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full shadow-sm shrink-0" style={{ backgroundColor: brandColor }} />
                    <Input
                      value={brandColor}
                      onChange={(e) => {
                        setBrandColor(e.target.value)
                        form.setFieldsValue({ color: e.target.value })
                      }}
                      className="rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 h-10 font-semibold flex-1"
                    />
                  </div>
                </Form.Item>
              </Card>

              {/* Operating Hours */}
              <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm dark:bg-slate-900" title={<span className="font-extrabold text-sm text-slate-700 dark:text-slate-200">Operating Hours</span>}>
                <div className="space-y-3">
                  {DAYS.map(day => {
                    const dayHours = operatingHours[day] || { open: '09:00', close: '17:00' }
                    return (
                      <div key={day} className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 w-20">{day}</span>
                        <Space>
                          <TimePicker
                            value={dayjs(dayHours.open, 'HH:mm')}
                            format="HH:mm"
                            allowClear={false}
                            onChange={(val) => setOperatingHours(prev => ({
                              ...prev,
                              [day]: { ...dayHours, open: val ? val.format('HH:mm') : '09:00' }
                            }))}
                            className="w-20 rounded-lg text-xs"
                          />
                          <span className="text-slate-400">-</span>
                          <TimePicker
                            value={dayjs(dayHours.close, 'HH:mm')}
                            format="HH:mm"
                            allowClear={false}
                            onChange={(val) => setOperatingHours(prev => ({
                              ...prev,
                              [day]: { ...dayHours, close: val ? val.format('HH:mm') : '17:00' }
                            }))}
                            className="w-20 rounded-lg text-xs"
                          />
                        </Space>
                      </div>
                    )
                  })}
                  <div className="flex items-center justify-between opacity-50 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 w-20">Saturday</span>
                    <span className="text-xs font-bold text-rose-500 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 rounded-md">Closed</span>
                  </div>
                  <div className="flex items-center justify-between opacity-50">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300 w-20">Sunday</span>
                    <span className="text-xs font-bold text-rose-500 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 rounded-md">Closed</span>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </Form>
      </Spin>
    </div>
  )
}
